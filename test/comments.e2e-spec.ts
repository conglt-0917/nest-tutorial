import { randomUUID } from 'node:crypto';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { DataSource, Like, Repository } from 'typeorm';
import { AppModule } from './../src/app.module.js';
import { Comment } from './../src/articles/comment.entity.js';
import { COMMENT_BODY_MAX_LENGTH } from './../src/articles/articles.constants.js';
import { User } from './../src/users/user.entity.js';

const RUN_ID = randomUUID().slice(0, 8);
const PASSWORD = 'Secret123!';

interface Session {
  id: string;
  token: string;
}

interface CommentBody {
  id: string;
  body: string;
  createdAt: string;
  updatedAt: string;
  author: {
    id: string;
    name: string;
    bio: string | null;
    avatarUrl: string | null;
    following: boolean;
  };
}

interface ListBody {
  comments: CommentBody[];
  commentsCount: number;
}

describe('Comments (e2e)', () => {
  let app: INestApplication<App>;
  let users: Repository<User>;
  let comments: Repository<Comment>;
  let counter = 0;

  const server = () => app.getHttpServer();
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function newSession(name = 'E2E Commenter'): Promise<Session> {
    const email = `e2e-${RUN_ID}-comments-${++counter}@example.com`;
    const registered = await request(server())
      .post('/auth/register')
      .send({ email, password: PASSWORD, name })
      .expect(201);
    const loggedIn = await request(server())
      .post('/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    return {
      id: (registered.body as { id: string }).id,
      token: (loggedIn.body as { accessToken: string }).accessToken,
    };
  }

  async function createArticle(session: Session): Promise<string> {
    const response = await request(server())
      .post('/articles')
      .set(auth(session.token))
      .send({ title: 'Commented', description: 'Desc', body: 'Body' })
      .expect(201);
    return (response.body as { slug: string }).slug;
  }

  async function addComment(
    session: Session,
    slug: string,
    body = 'Nice article',
  ): Promise<CommentBody> {
    const response = await request(server())
      .post(`/articles/${slug}/comments`)
      .set(auth(session.token))
      .send({ body })
      .expect(201);
    return response.body as CommentBody;
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
    const dataSource = app.get(DataSource);
    users = dataSource.getRepository(User);
    comments = dataSource.getRepository(Comment);
  });

  afterAll(async () => {
    await users.delete({ email: Like(`e2e-${RUN_ID}-%`) });
    await app.close();
  });

  describe('authentication', () => {
    it.each([
      ['post', '/articles/some-slug/comments'],
      ['get', '/articles/some-slug/comments'],
      ['delete', `/articles/some-slug/comments/${randomUUID()}`],
    ] as const)('%s %s requires a token', async (method, path) => {
      await request(server())[method](path).expect(401);
    });
  });

  describe('POST /articles/:slug/comments', () => {
    it('creates a trimmed comment with the author view', async () => {
      const author = await newSession('Article Author');
      const commenter = await newSession('Commenter');
      const slug = await createArticle(author);

      const created = await addComment(commenter, slug, '  Great read  ');

      expect(created).toMatchObject({
        body: 'Great read',
        author: {
          id: commenter.id,
          name: 'Commenter',
          bio: null,
          avatarUrl: null,
          following: false,
        },
      });
      expect(created.id).toEqual(expect.any(String));
      expect(created.createdAt).toEqual(expect.any(String));
    });

    it.each([
      ['missing', {}],
      ['blank', { body: '   ' }],
      ['not a string', { body: 42 }],
      ['too long', { body: 'a'.repeat(COMMENT_BODY_MAX_LENGTH + 1) }],
    ])('returns 400 when the body is %s', async (_name, payload) => {
      const author = await newSession();
      const slug = await createArticle(author);

      await request(server())
        .post(`/articles/${slug}/comments`)
        .set(auth(author.token))
        .send(payload)
        .expect(400);
    });

    it('returns 404 for an unknown slug', async () => {
      const session = await newSession();

      await request(server())
        .post('/articles/missing-slug/comments')
        .set(auth(session.token))
        .send({ body: 'Hello' })
        .expect(404);
    });
  });

  describe('GET /articles/:slug/comments', () => {
    it('lists only the comments of the article, newest first', async () => {
      const author = await newSession();
      const commenter = await newSession();
      const slug = await createArticle(author);
      const otherSlug = await createArticle(author);
      const first = await addComment(commenter, slug, 'first');
      const second = await addComment(author, slug, 'second');
      await addComment(commenter, otherSlug, 'elsewhere');

      const response = await request(server())
        .get(`/articles/${slug}/comments`)
        .set(auth(commenter.token))
        .expect(200);
      const body = response.body as ListBody;

      expect(body.commentsCount).toBe(2);
      expect(body.comments.map((comment) => comment.id)).toEqual([
        second.id,
        first.id,
      ]);
    });

    it('shows whether the viewer follows each comment author', async () => {
      const author = await newSession();
      const viewer = await newSession();
      const slug = await createArticle(author);
      await addComment(author, slug);
      await request(server())
        .post(`/users/${author.id}/follow`)
        .set(auth(viewer.token))
        .expect(200);

      const response = await request(server())
        .get(`/articles/${slug}/comments`)
        .set(auth(viewer.token))
        .expect(200);

      expect((response.body as ListBody).comments[0].author.following).toBe(
        true,
      );
    });

    it('paginates with limit and offset', async () => {
      const author = await newSession();
      const slug = await createArticle(author);
      const created: CommentBody[] = [];
      for (const body of ['one', 'two', 'three']) {
        created.push(await addComment(author, slug, body));
      }

      const response = await request(server())
        .get(`/articles/${slug}/comments?limit=1&offset=1`)
        .set(auth(author.token))
        .expect(200);
      const body = response.body as ListBody;

      expect(body.commentsCount).toBe(3);
      expect(body.comments.map((comment) => comment.id)).toEqual([
        created[1].id,
      ]);
    });

    it('returns 400 for invalid pagination', async () => {
      const author = await newSession();
      const slug = await createArticle(author);

      await request(server())
        .get(`/articles/${slug}/comments?limit=0`)
        .set(auth(author.token))
        .expect(400);
    });

    it('hides comments of deactivated users', async () => {
      const author = await newSession();
      const leaver = await newSession();
      const slug = await createArticle(author);
      await addComment(leaver, slug);
      const kept = await addComment(author, slug);
      await users.update({ id: leaver.id }, { active: false });

      const response = await request(server())
        .get(`/articles/${slug}/comments`)
        .set(auth(author.token))
        .expect(200);
      const body = response.body as ListBody;

      expect(body.commentsCount).toBe(1);
      expect(body.comments.map((comment) => comment.id)).toEqual([kept.id]);
    });

    it('returns 404 for an unknown slug', async () => {
      const session = await newSession();

      await request(server())
        .get('/articles/missing-slug/comments')
        .set(auth(session.token))
        .expect(404);
    });
  });

  describe('DELETE /articles/:slug/comments/:id', () => {
    it('lets the comment author delete it', async () => {
      const author = await newSession();
      const commenter = await newSession();
      const slug = await createArticle(author);
      const created = await addComment(commenter, slug);

      await request(server())
        .delete(`/articles/${slug}/comments/${created.id}`)
        .set(auth(commenter.token))
        .expect(204);

      const response = await request(server())
        .get(`/articles/${slug}/comments`)
        .set(auth(commenter.token))
        .expect(200);
      expect((response.body as ListBody).commentsCount).toBe(0);
      await request(server())
        .delete(`/articles/${slug}/comments/${created.id}`)
        .set(auth(commenter.token))
        .expect(404);
    });

    it('returns 403 for someone else, including the article author', async () => {
      const author = await newSession();
      const commenter = await newSession();
      const slug = await createArticle(author);
      const created = await addComment(commenter, slug);

      await request(server())
        .delete(`/articles/${slug}/comments/${created.id}`)
        .set(auth(author.token))
        .expect(403);

      expect(await comments.existsBy({ id: created.id })).toBe(true);
    });

    it('returns 404 when the comment belongs to another article', async () => {
      const author = await newSession();
      const slug = await createArticle(author);
      const otherSlug = await createArticle(author);
      const created = await addComment(author, slug);

      await request(server())
        .delete(`/articles/${otherSlug}/comments/${created.id}`)
        .set(auth(author.token))
        .expect(404);
    });

    it('returns 404 for an unknown comment or slug', async () => {
      const author = await newSession();
      const slug = await createArticle(author);
      const created = await addComment(author, slug);

      await request(server())
        .delete(`/articles/${slug}/comments/${randomUUID()}`)
        .set(auth(author.token))
        .expect(404);
      await request(server())
        .delete(`/articles/missing-slug/comments/${created.id}`)
        .set(auth(author.token))
        .expect(404);
    });

    it('returns 400 for an id that is not a UUID', async () => {
      const author = await newSession();
      const slug = await createArticle(author);

      await request(server())
        .delete(`/articles/${slug}/comments/not-a-uuid`)
        .set(auth(author.token))
        .expect(400);
    });
  });

  describe('commentsCount on articles', () => {
    it('starts at zero and follows adds, deletes and deactivations', async () => {
      const author = await newSession();
      const leaver = await newSession();
      const slug = await createArticle(author);
      const countOf = async () => {
        const response = await request(server())
          .get(`/articles/${slug}`)
          .set(auth(author.token))
          .expect(200);
        return (response.body as { commentsCount: number }).commentsCount;
      };

      expect(await countOf()).toBe(0);

      const mine = await addComment(author, slug);
      await addComment(author, slug);
      await addComment(leaver, slug);
      expect(await countOf()).toBe(3);

      await request(server())
        .delete(`/articles/${slug}/comments/${mine.id}`)
        .set(auth(author.token))
        .expect(204);
      expect(await countOf()).toBe(2);

      await users.update({ id: leaver.id }, { active: false });
      expect(await countOf()).toBe(1);
    });

    it('is included in list items', async () => {
      const author = await newSession();
      const slug = await createArticle(author);
      await addComment(author, slug);

      const response = await request(server())
        .get(`/articles?authorId=${author.id}`)
        .set(auth(author.token))
        .expect(200);
      const items = (
        response.body as { articles: { slug: string; commentsCount: number }[] }
      ).articles;

      expect(items.find((item) => item.slug === slug)?.commentsCount).toBe(1);
    });
  });

  describe('article deletion', () => {
    it('removes the comments of the article', async () => {
      const author = await newSession();
      const slug = await createArticle(author);
      const created = await addComment(author, slug);

      await request(server())
        .delete(`/articles/${slug}`)
        .set(auth(author.token))
        .expect(204);

      expect(await comments.existsBy({ id: created.id })).toBe(false);
    });
  });

  describe('inactive viewer', () => {
    it('gets 401 on every comment route', async () => {
      const author = await newSession();
      const viewer = await newSession();
      const slug = await createArticle(author);
      const created = await addComment(viewer, slug);
      await users.update({ id: viewer.id }, { active: false });

      await request(server())
        .post(`/articles/${slug}/comments`)
        .set(auth(viewer.token))
        .send({ body: 'Hello' })
        .expect(401);
      await request(server())
        .get(`/articles/${slug}/comments`)
        .set(auth(viewer.token))
        .expect(401);
      await request(server())
        .delete(`/articles/${slug}/comments/${created.id}`)
        .set(auth(viewer.token))
        .expect(401);
    });
  });
});
