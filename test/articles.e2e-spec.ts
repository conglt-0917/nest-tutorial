import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import request from 'supertest';
import { QueryFailedError, Repository } from 'typeorm';
import { Article } from './../src/articles/article.entity.js';
import {
  BODY_MAX_LENGTH,
  DESCRIPTION_MAX_LENGTH,
  SLUG_RETRY_ATTEMPTS,
  TITLE_MAX_LENGTH,
} from './../src/articles/articles.constants.js';
import { Comment } from './../src/articles/comment.entity.js';
import { Favorite } from './../src/articles/favorite.entity.js';
import { buildSlug } from './../src/common/utils/slug.util.js';
import { User } from './../src/users/user.entity.js';
import {
  ArticlesWorld,
  seedArticlesWorld,
} from './fixtures/articles.fixture.js';
import {
  accessTokenFor,
  refreshTokenFor,
  revokeToken,
} from './support/factories.js';
import { createTestApp, resetState, TestContext } from './support/test-app.js';

vi.mock(
  import('./../src/common/utils/slug.util.js'),
  async (importOriginal) => {
    const actual = await importOriginal();
    return { ...actual, buildSlug: vi.fn(actual.buildSlug) };
  },
);

const UNAUTHORIZED = 'Access token is missing, invalid or revoked';
const NOT_FOUND = { en: 'Article not found', vi: 'Không tìm thấy bài viết' };
const NOT_AUTHOR = {
  en: 'Only the author can modify this article',
  vi: 'Chỉ tác giả mới có thể chỉnh sửa bài viết này',
};

type UserName = 'alice' | 'bob' | 'carol' | 'dave' | 'ghost';

interface AuthorBody {
  id: string;
  name: string;
  bio: string | null;
  avatarUrl: string | null;
  following: boolean;
}

interface ArticleBody {
  slug: string;
  title: string;
  description: string;
  body?: string;
  favorited: boolean;
  favoritesCount: number;
  commentsCount: number;
  createdAt: string;
  updatedAt: string;
  author: AuthorBody;
}

interface ListBody {
  articles: ArticleBody[];
  articlesCount: number;
}

interface ErrorBody {
  statusCode: number;
  message: string | string[];
}

const ROUTES = [
  ['post', '/articles'],
  ['get', '/articles'],
  ['get', '/articles/feed'],
  ['get', '/articles/alice-old'],
  ['patch', '/articles/alice-old'],
  ['delete', '/articles/alice-old'],
  ['post', '/articles/alice-old/favorite'],
  ['delete', '/articles/alice-old/favorite'],
] as const;

describe('ArticlesController (e2e)', () => {
  let context: TestContext;
  let world: ArticlesWorld;
  let tokens: Record<UserName, string>;
  let articles: Repository<Article>;
  let favorites: Repository<Favorite>;
  let comments: Repository<Comment>;

  const server = () => context.app.getHttpServer();
  const as = (name: UserName) => ({ Authorization: `Bearer ${tokens[name]}` });

  const authorView = (
    user: User,
    overrides: Partial<AuthorBody> = {},
  ): AuthorBody => ({
    id: user.id,
    name: user.name,
    bio: user.bio,
    avatarUrl: null,
    following: false,
    ...overrides,
  });

  const aliceView = (following: boolean) =>
    authorView(world.users.alice, {
      avatarUrl: world.aliceAvatar.url,
      following,
    });

  const articleView = (
    article: Article,
    author: AuthorBody,
    flags: Pick<ArticleBody, 'favorited' | 'favoritesCount' | 'commentsCount'>,
  ): ArticleBody => ({
    slug: article.slug,
    title: article.title,
    description: article.description,
    body: article.body,
    ...flags,
    createdAt: article.createdAt.toISOString(),
    updatedAt: article.updatedAt.toISOString(),
    author,
  });

  const summaryView = (...args: Parameters<typeof articleView>) => {
    const { body: _body, ...summary } = articleView(...args);
    return summary;
  };

  beforeAll(async () => {
    context = await createTestApp();
    articles = context.dataSource.getRepository(Article);
    favorites = context.dataSource.getRepository(Favorite);
    comments = context.dataSource.getRepository(Comment);
  });

  beforeEach(async () => {
    world = await seedArticlesWorld(context.dataSource);
    const { alice, bob, carol, dave } = world.users;
    const ghost = { id: randomUUID(), email: 'ghost@example.com' };
    const [aliceToken, bobToken, carolToken, daveToken, ghostToken] =
      await Promise.all(
        [alice, bob, carol, dave, ghost].map((user) =>
          accessTokenFor(context.app, user),
        ),
      );
    tokens = {
      alice: aliceToken,
      bob: bobToken,
      carol: carolToken,
      dave: daveToken,
      ghost: ghostToken,
    };
  });

  afterEach(async () => {
    vi.mocked(buildSlug).mockReset();
    vi.restoreAllMocks();
    await resetState(context);
  });

  afterAll(async () => {
    await context.app.close();
  });

  describe('AuthGuard', () => {
    it.each(ROUTES)(
      '%s %s returns 401 without a token',
      async (method, path) => {
        const response = await request(server())[method](path).expect(401);

        expect((response.body as ErrorBody).message).toBe(UNAUTHORIZED);
      },
    );

    it.each([
      ['a non-Bearer scheme', () => 'Basic dXNlcjpwYXNz'],
      ['a Bearer scheme without a token', () => 'Bearer'],
      ['a malformed token', () => 'Bearer not.a.jwt'],
      [
        'a refresh token used as an access token',
        (refresh: string) => `Bearer ${refresh}`,
      ],
    ])('returns 401 for %s', async (_case, header) => {
      const refresh = await refreshTokenFor(context.app, world.users.bob);

      const response = await request(server())
        .get('/articles/alice-old')
        .set('Authorization', header(refresh))
        .expect(401);

      expect((response.body as ErrorBody).message).toBe(UNAUTHORIZED);
    });

    it('returns 401 for a revoked access token', async () => {
      await revokeToken(context.app, tokens.bob);

      await request(server())
        .get('/articles/alice-old')
        .set(as('bob'))
        .expect(401);
    });

    it('lets a valid, unrevoked access token through', async () => {
      await request(server())
        .get('/articles/alice-old')
        .set(as('bob'))
        .expect(200);
    });
  });

  describe('active viewer check', () => {
    it.each(ROUTES)(
      '%s %s returns 401 for an inactive viewer',
      async (method, path) => {
        const response = await request(server())
          [method](path)
          .set(as('dave'))
          .send({ title: 'T', description: 'D', body: 'B' })
          .expect(401);

        expect((response.body as ErrorBody).message).toBe(UNAUTHORIZED);
      },
    );

    it.each(ROUTES)(
      '%s %s returns 401 for a viewer that no longer exists',
      async (method, path) => {
        await request(server())
          [method](path)
          .set(as('ghost'))
          .send({ title: 'T', description: 'D', body: 'B' })
          .expect(401);
      },
    );

    it('leaves the data untouched when the viewer is rejected', async () => {
      await request(server())
        .delete('/articles/dave-draft')
        .set(as('dave'))
        .expect(401);

      expect(await articles.countBy({ slug: 'dave-draft' })).toBe(1);
    });
  });

  describe('POST /articles', () => {
    it('creates a trimmed article owned by the viewer', async () => {
      const response = await request(server())
        .post('/articles')
        .set(as('alice'))
        .send({
          title: '  Học NestJS  ',
          description: '  Intro  ',
          body: '  Content  ',
          slug: 'hijacked',
        })
        .expect(201);
      const body = response.body as ArticleBody;

      expect(body).toEqual({
        slug: expect.stringMatching(/^hoc-nestjs-[0-9a-f]{8}$/) as string,
        title: 'Học NestJS',
        description: 'Intro',
        body: 'Content',
        favorited: false,
        favoritesCount: 0,
        commentsCount: 0,
        createdAt: expect.any(String) as string,
        updatedAt: expect.any(String) as string,
        author: aliceView(false),
      });
      await expect(
        articles.findOneByOrFail({ slug: body.slug }),
      ).resolves.toMatchObject({
        authorId: world.users.alice.id,
        title: 'Học NestJS',
        description: 'Intro',
        body: 'Content',
      });
      expect(await articles.countBy({ slug: 'hijacked' })).toBe(0);
    });

    it.each([
      ['title', 'missing', undefined],
      ['title', 'blank', '   '],
      ['title', 'not a string', 42],
      ['title', 'too long', 'a'.repeat(TITLE_MAX_LENGTH + 1)],
      ['description', 'missing', undefined],
      ['description', 'blank', '   '],
      ['description', 'not a string', 42],
      ['description', 'too long', 'a'.repeat(DESCRIPTION_MAX_LENGTH + 1)],
      ['body', 'missing', undefined],
      ['body', 'blank', '   '],
      ['body', 'not a string', 42],
      ['body', 'too long', 'a'.repeat(BODY_MAX_LENGTH + 1)],
    ])('returns 400 when %s is %s', async (field, _case, value) => {
      const before = await articles.count();

      await request(server())
        .post('/articles')
        .set(as('alice'))
        .send({ title: 'T', description: 'D', body: 'B', [field]: value })
        .expect(400);

      expect(await articles.count()).toBe(before);
    });

    it('translates validation messages', async () => {
      const english = await request(server())
        .post('/articles')
        .set(as('alice'))
        .send({ title: '  ', description: 'D', body: 'B' })
        .expect(400);
      const vietnamese = await request(server())
        .post('/articles?lang=vi')
        .set(as('alice'))
        .send({ title: '  ', description: 'D', body: 'B' })
        .expect(400);

      expect(JSON.stringify(english.body)).toContain('title cannot be empty');
      expect(JSON.stringify(vietnamese.body)).toContain(
        'tiêu đề không được để trống',
      );
    });

    it('retries with a new slug after a slug collision', async () => {
      vi.mocked(buildSlug).mockReturnValueOnce(world.articles.aliceOld.slug);

      const response = await request(server())
        .post('/articles')
        .set(as('bob'))
        .send({ title: 'Alice old', description: 'D', body: 'B' })
        .expect(201);
      const body = response.body as ArticleBody;

      expect(body.slug).toMatch(/^alice-old-[0-9a-f]{8}$/);
      expect(vi.mocked(buildSlug)).toHaveBeenCalledTimes(2);
      await expect(
        articles.findOneByOrFail({ slug: body.slug }),
      ).resolves.toMatchObject({ authorId: world.users.bob.id });
    });

    it('gives up with 500 after repeated slug collisions', async () => {
      vi.mocked(buildSlug).mockReturnValue(world.articles.aliceOld.slug);
      const logError = vi
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      const before = await articles.count();

      await request(server())
        .post('/articles')
        .set(as('bob'))
        .send({ title: 'Alice old', description: 'D', body: 'B' })
        .expect(500);

      expect(vi.mocked(buildSlug)).toHaveBeenCalledTimes(SLUG_RETRY_ATTEMPTS);
      expect(logError.mock.calls[0]?.[0]).toBeInstanceOf(QueryFailedError);
      expect(await articles.count()).toBe(before);
    });
  });

  describe('GET /articles', () => {
    it('lists articles of active authors, newest first, without the body', async () => {
      const response = await request(server())
        .get('/articles')
        .set(as('bob'))
        .expect(200);
      const { aliceOld, aliceNew, carolPost } = world.articles;

      expect(response.body).toEqual({
        articles: [
          summaryView(carolPost, authorView(world.users.carol), {
            favorited: true,
            favoritesCount: 1,
            commentsCount: 0,
          }),
          summaryView(aliceNew, aliceView(true), {
            favorited: false,
            favoritesCount: 0,
            commentsCount: 0,
          }),
          summaryView(aliceOld, aliceView(true), {
            favorited: false,
            favoritesCount: 1,
            commentsCount: 1,
          }),
        ],
        articlesCount: 3,
      });
    });

    it('reports the favorited flag from the viewer perspective', async () => {
      const response = await request(server())
        .get('/articles')
        .set(as('carol'))
        .expect(200);
      const list = response.body as ListBody;

      expect(
        list.articles.map((a) => [a.slug, a.favorited, a.author.following]),
      ).toEqual([
        ['carol-post', false, false],
        ['alice-new', false, false],
        ['alice-old', true, false],
      ]);
    });

    it('filters by authorId only', async () => {
      const response = await request(server())
        .get(`/articles?authorId=${world.users.alice.id}`)
        .set(as('bob'))
        .expect(200);
      const list = response.body as ListBody;

      expect(list.articlesCount).toBe(2);
      expect(list.articles.map((a) => a.slug)).toEqual([
        'alice-new',
        'alice-old',
      ]);
    });

    it('filters by favoritedBy only', async () => {
      const response = await request(server())
        .get(`/articles?favoritedBy=${world.users.carol.id}`)
        .set(as('bob'))
        .expect(200);
      const list = response.body as ListBody;

      expect(list.articlesCount).toBe(1);
      expect(list.articles.map((a) => a.slug)).toEqual(['alice-old']);
    });

    it.each([
      ['carol', 'bob', ['carol-post']],
      ['alice', 'bob', []],
    ] as const)(
      'combines authorId=%s and favoritedBy=%s',
      async (author, fan, expected) => {
        const response = await request(server())
          .get(
            `/articles?authorId=${world.users[author].id}&favoritedBy=${world.users[fan].id}`,
          )
          .set(as('alice'))
          .expect(200);
        const list = response.body as ListBody;

        expect(list.articles.map((a) => a.slug)).toEqual(expected);
        expect(list.articlesCount).toBe(expected.length);
      },
    );

    it('hides articles of an inactive author', async () => {
      const response = await request(server())
        .get(`/articles?authorId=${world.users.dave.id}`)
        .set(as('bob'))
        .expect(200);

      expect(response.body).toEqual({ articles: [], articlesCount: 0 });
    });

    it('returns an empty page for an unknown author', async () => {
      const response = await request(server())
        .get(`/articles?authorId=${randomUUID()}`)
        .set(as('bob'))
        .expect(200);

      expect(response.body).toEqual({ articles: [], articlesCount: 0 });
    });

    it('paginates with limit and offset while counting every match', async () => {
      const response = await request(server())
        .get('/articles?limit=1&offset=1')
        .set(as('bob'))
        .expect(200);
      const list = response.body as ListBody;

      expect(list.articlesCount).toBe(3);
      expect(list.articles.map((a) => a.slug)).toEqual(['alice-new']);
    });

    it('returns an empty page past the last article', async () => {
      const response = await request(server())
        .get('/articles?offset=3')
        .set(as('bob'))
        .expect(200);

      expect(response.body).toEqual({ articles: [], articlesCount: 3 });
    });

    it.each([
      'limit=0',
      'limit=101',
      'limit=abc',
      'limit=1.5',
      'offset=-1',
      'authorId=not-a-uuid',
      'favoritedBy=not-a-uuid',
    ])('returns 400 for %s', async (query) => {
      await request(server())
        .get(`/articles?${query}`)
        .set(as('bob'))
        .expect(400);
    });
  });

  describe('GET /articles/feed', () => {
    it('lists articles of followed active authors only', async () => {
      const response = await request(server())
        .get('/articles/feed')
        .set(as('bob'))
        .expect(200);
      const { aliceOld, aliceNew } = world.articles;

      expect(response.body).toEqual({
        articles: [
          summaryView(aliceNew, aliceView(true), {
            favorited: false,
            favoritesCount: 0,
            commentsCount: 0,
          }),
          summaryView(aliceOld, aliceView(true), {
            favorited: false,
            favoritesCount: 1,
            commentsCount: 1,
          }),
        ],
        articlesCount: 2,
      });
    });

    it('is empty when the viewer follows nobody', async () => {
      const response = await request(server())
        .get('/articles/feed')
        .set(as('carol'))
        .expect(200);

      expect(response.body).toEqual({ articles: [], articlesCount: 0 });
    });

    it('paginates the feed', async () => {
      const response = await request(server())
        .get('/articles/feed?limit=1&offset=1')
        .set(as('bob'))
        .expect(200);
      const list = response.body as ListBody;

      expect(list.articlesCount).toBe(2);
      expect(list.articles.map((a) => a.slug)).toEqual(['alice-old']);
    });

    it.each(['limit=0', 'offset=-1'])('returns 400 for %s', async (query) => {
      await request(server())
        .get(`/articles/feed?${query}`)
        .set(as('bob'))
        .expect(400);
    });
  });

  describe('GET /articles/:slug', () => {
    it('returns the full article for a follower', async () => {
      const response = await request(server())
        .get('/articles/alice-old')
        .set(as('bob'))
        .expect(200);

      expect(response.body).toEqual(
        articleView(world.articles.aliceOld, aliceView(true), {
          favorited: false,
          favoritesCount: 1,
          commentsCount: 1,
        }),
      );
    });

    it('marks the article favorited for a fan', async () => {
      const response = await request(server())
        .get('/articles/alice-old')
        .set(as('carol'))
        .expect(200);

      expect(response.body).toMatchObject({
        favorited: true,
        author: { following: false },
      });
    });

    it.each(['en', 'vi'] as const)(
      'returns 404 for an unknown slug (%s)',
      async (lang) => {
        const response = await request(server())
          .get(`/articles/missing-slug?lang=${lang}`)
          .set(as('bob'))
          .expect(404);

        expect((response.body as ErrorBody).message).toBe(NOT_FOUND[lang]);
      },
    );

    it('returns 404 for an article of an inactive author', async () => {
      await request(server())
        .get('/articles/dave-draft')
        .set(as('bob'))
        .expect(404);
    });
  });

  describe('PATCH /articles/:slug', () => {
    it('updates only the given fields and keeps the slug', async () => {
      const response = await request(server())
        .patch('/articles/alice-old')
        .set(as('alice'))
        .send({ title: '  New title  ', body: 'New body', slug: 'hijacked' })
        .expect(200);
      const body = response.body as ArticleBody;

      expect(body).toMatchObject({
        slug: 'alice-old',
        title: 'New title',
        description: 'Alice old description',
        body: 'New body',
        favoritesCount: 1,
        commentsCount: 1,
        author: aliceView(false),
      });
      expect(body.updatedAt).not.toBe(
        world.articles.aliceOld.updatedAt.toISOString(),
      );
      await expect(
        articles.findOneByOrFail({ id: world.articles.aliceOld.id }),
      ).resolves.toMatchObject({
        slug: 'alice-old',
        title: 'New title',
        description: 'Alice old description',
        body: 'New body',
      });
    });

    it('returns the article unchanged for an empty body', async () => {
      const response = await request(server())
        .patch('/articles/alice-old')
        .set(as('alice'))
        .send({})
        .expect(200);

      expect(response.body).toEqual(
        articleView(world.articles.aliceOld, aliceView(false), {
          favorited: false,
          favoritesCount: 1,
          commentsCount: 1,
        }),
      );
      await expect(
        articles.findOneByOrFail({ id: world.articles.aliceOld.id }),
      ).resolves.toEqual(world.articles.aliceOld);
    });

    it.each(['en', 'vi'] as const)(
      'returns 403 for someone who is not the author (%s)',
      async (lang) => {
        const response = await request(server())
          .patch(`/articles/alice-old?lang=${lang}`)
          .set(as('bob'))
          .send({ title: 'Hijacked' })
          .expect(403);

        expect((response.body as ErrorBody).message).toBe(NOT_AUTHOR[lang]);
        await expect(
          articles.findOneByOrFail({ id: world.articles.aliceOld.id }),
        ).resolves.toEqual(world.articles.aliceOld);
      },
    );

    it.each(['missing-slug', 'dave-draft'])(
      'returns 404 for %s',
      async (slug) => {
        await request(server())
          .patch(`/articles/${slug}`)
          .set(as('alice'))
          .send({ title: 'x' })
          .expect(404);
      },
    );

    it.each([
      ['a blank title', { title: '  ' }],
      ['a blank description', { description: '  ' }],
      ['a blank body', { body: '  ' }],
      ['a non-string title', { title: 1 }],
      ['a title too long', { title: 'a'.repeat(TITLE_MAX_LENGTH + 1) }],
    ])('returns 400 for %s', async (_case, payload) => {
      await request(server())
        .patch('/articles/alice-old')
        .set(as('alice'))
        .send(payload)
        .expect(400);

      await expect(
        articles.findOneByOrFail({ id: world.articles.aliceOld.id }),
      ).resolves.toEqual(world.articles.aliceOld);
    });
  });

  describe('DELETE /articles/:slug', () => {
    it('deletes the article with its favorites and comments', async () => {
      const { aliceOld } = world.articles;

      const response = await request(server())
        .delete('/articles/alice-old')
        .set(as('alice'))
        .expect(204);

      expect(response.body).toEqual({});
      expect(await articles.countBy({ id: aliceOld.id })).toBe(0);
      expect(await favorites.countBy({ articleId: aliceOld.id })).toBe(0);
      expect(await comments.countBy({ articleId: aliceOld.id })).toBe(0);
      expect(await articles.count()).toBe(3);
    });

    it('returns 403 for someone who is not the author', async () => {
      const response = await request(server())
        .delete('/articles/alice-old')
        .set(as('bob'))
        .expect(403);

      expect((response.body as ErrorBody).message).toBe(NOT_AUTHOR.en);
      expect(await articles.countBy({ id: world.articles.aliceOld.id })).toBe(
        1,
      );
    });

    it.each(['missing-slug', 'dave-draft'])(
      'returns 404 for %s',
      async (slug) => {
        await request(server())
          .delete(`/articles/${slug}`)
          .set(as('alice'))
          .expect(404);

        expect(await articles.count()).toBe(4);
      },
    );
  });

  describe('POST /articles/:slug/favorite', () => {
    it('favorites an article not yet favorited', async () => {
      const response = await request(server())
        .post('/articles/alice-old/favorite')
        .set(as('bob'))
        .expect(200);

      expect(response.body).toEqual(
        articleView(world.articles.aliceOld, aliceView(true), {
          favorited: true,
          favoritesCount: 2,
          commentsCount: 1,
        }),
      );
      expect(
        await favorites.countBy({
          userId: world.users.bob.id,
          articleId: world.articles.aliceOld.id,
        }),
      ).toBe(1);
    });

    it('is idempotent for an article already favorited', async () => {
      const response = await request(server())
        .post('/articles/alice-old/favorite')
        .set(as('carol'))
        .expect(200);

      expect(response.body).toMatchObject({
        favorited: true,
        favoritesCount: 1,
      });
      expect(
        await favorites.countBy({ articleId: world.articles.aliceOld.id }),
      ).toBe(2);
    });

    it.each(['missing-slug', 'dave-draft'])(
      'returns 404 for %s',
      async (slug) => {
        const before = await favorites.count();

        await request(server())
          .post(`/articles/${slug}/favorite`)
          .set(as('bob'))
          .expect(404);

        expect(await favorites.count()).toBe(before);
      },
    );
  });

  describe('DELETE /articles/:slug/favorite', () => {
    it('unfavorites an article the viewer favorited', async () => {
      const response = await request(server())
        .delete('/articles/alice-old/favorite')
        .set(as('carol'))
        .expect(200);

      expect(response.body).toEqual(
        articleView(world.articles.aliceOld, aliceView(false), {
          favorited: false,
          favoritesCount: 0,
          commentsCount: 1,
        }),
      );
      expect(
        await favorites.countBy({
          userId: world.users.carol.id,
          articleId: world.articles.aliceOld.id,
        }),
      ).toBe(0);
    });

    it('is a no-op for an article the viewer never favorited', async () => {
      const before = await favorites.count();

      const response = await request(server())
        .delete('/articles/alice-new/favorite')
        .set(as('bob'))
        .expect(200);

      expect(response.body).toMatchObject({
        favorited: false,
        favoritesCount: 0,
      });
      expect(await favorites.count()).toBe(before);
    });

    it.each(['missing-slug', 'dave-draft'])(
      'returns 404 for %s',
      async (slug) => {
        await request(server())
          .delete(`/articles/${slug}/favorite`)
          .set(as('carol'))
          .expect(404);
      },
    );
  });
});
