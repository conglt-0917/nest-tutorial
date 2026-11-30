import {
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import { UsersService } from '../users/users.service.js';
import { Article } from './article.entity.js';
import { ArticlesService } from './articles.service.js';
import { AuthorsService } from './authors.service.js';
import { Comment } from './comment.entity.js';
import { CommentsService } from './comments.service.js';

describe('CommentsService', () => {
  const now = new Date('2026-01-01T00:00:00Z');
  const article = { id: 'a1', slug: 'hello-1a2b3c4d' } as Article;
  const comment = {
    id: 'c1',
    body: 'Nice',
    articleId: 'a1',
    authorId: 'author',
    createdAt: now,
    updatedAt: now,
  } as Comment;
  const author = {
    id: 'author',
    name: 'Writer',
    bio: null,
    avatarUrl: null,
    following: false,
  };

  const queryBuilderMock = {
    innerJoin: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    addOrderBy: vi.fn().mockReturnThis(),
    offset: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    getOne: vi.fn(),
    getManyAndCount: vi.fn(),
  };
  const repositoryMock = {
    createQueryBuilder: vi.fn(() => queryBuilderMock),
    create: vi.fn((data: Partial<Comment>) => ({ ...data })),
    save: vi.fn(),
    delete: vi.fn(),
  };
  const usersServiceMock = { getActiveUser: vi.fn() };
  const articlesServiceMock = { getBySlug: vi.fn() };
  const authorsServiceMock = { buildAuthors: vi.fn() };
  let service: CommentsService;

  beforeEach(async () => {
    vi.clearAllMocks();
    usersServiceMock.getActiveUser.mockResolvedValue({ id: 'viewer' });
    articlesServiceMock.getBySlug.mockResolvedValue(article);
    authorsServiceMock.buildAuthors.mockResolvedValue(
      new Map([['author', author]]),
    );
    const moduleRef: TestingModule = await Test.createTestingModule({
      providers: [
        CommentsService,
        { provide: getRepositoryToken(Comment), useValue: repositoryMock },
        { provide: UsersService, useValue: usersServiceMock },
        { provide: ArticlesService, useValue: articlesServiceMock },
        { provide: AuthorsService, useValue: authorsServiceMock },
        { provide: I18nService, useValue: { t: vi.fn((key: string) => key) } },
      ],
    }).compile();
    service = moduleRef.get(CommentsService);
  });

  it.each([
    ['create', () => service.create('viewer', 's', 'Nice')],
    ['list', () => service.list('viewer', 's', { limit: 20, offset: 0 })],
    ['remove', () => service.remove('viewer', 's', 'c1')],
  ])('%s rejects an inactive viewer with 401', async (_name, call) => {
    const error = new UnauthorizedException('auth.UNAUTHORIZED');
    usersServiceMock.getActiveUser.mockRejectedValue(error);

    await expect(call()).rejects.toBe(error);
    expect(repositoryMock.save).not.toHaveBeenCalled();
    expect(repositoryMock.delete).not.toHaveBeenCalled();
  });

  it.each([
    ['create', () => service.create('viewer', 'missing', 'Nice')],
    ['list', () => service.list('viewer', 'missing', { limit: 20, offset: 0 })],
    ['remove', () => service.remove('viewer', 'missing', 'c1')],
  ])(
    '%s prefers 401 over 404 when the viewer is inactive and the article unknown',
    async (_name, call) => {
      const unauthorized = new UnauthorizedException('auth.UNAUTHORIZED');
      usersServiceMock.getActiveUser.mockRejectedValue(unauthorized);
      articlesServiceMock.getBySlug.mockRejectedValue(
        new NotFoundException('articles.ARTICLE_NOT_FOUND'),
      );

      await expect(call()).rejects.toBe(unauthorized);
    },
  );

  it('looks up the viewer and the article in parallel', async () => {
    let resolveViewer: (value: unknown) => void = () => undefined;
    usersServiceMock.getActiveUser.mockReturnValue(
      new Promise((resolve) => {
        resolveViewer = resolve;
      }),
    );
    queryBuilderMock.getManyAndCount.mockResolvedValue([[], 0]);

    const pending = service.list('viewer', 's', { limit: 20, offset: 0 });
    await Promise.resolve();

    expect(articlesServiceMock.getBySlug).toHaveBeenCalledWith('s');
    resolveViewer({ id: 'viewer' });
    await expect(pending).resolves.toMatchObject({ commentsCount: 0 });
  });

  it.each([
    ['create', () => service.create('viewer', 'missing', 'Nice')],
    ['list', () => service.list('viewer', 'missing', { limit: 20, offset: 0 })],
    ['remove', () => service.remove('viewer', 'missing', 'c1')],
  ])('%s is a 404 for an unknown article', async (_name, call) => {
    const error = new NotFoundException('articles.ARTICLE_NOT_FOUND');
    articlesServiceMock.getBySlug.mockRejectedValue(error);

    await expect(call()).rejects.toBe(error);
    expect(repositoryMock.save).not.toHaveBeenCalled();
    expect(repositoryMock.delete).not.toHaveBeenCalled();
  });

  describe('create', () => {
    it('saves the comment on the article by the viewer and returns the view', async () => {
      repositoryMock.save.mockResolvedValue(comment);

      const result = await service.create('author', article.slug, 'Nice');

      expect(articlesServiceMock.getBySlug).toHaveBeenCalledWith(article.slug);
      expect(repositoryMock.save).toHaveBeenCalledWith({
        body: 'Nice',
        articleId: 'a1',
        authorId: 'author',
      });
      expect(authorsServiceMock.buildAuthors).toHaveBeenCalledWith('author', [
        'author',
      ]);
      expect(result).toEqual({
        id: 'c1',
        body: 'Nice',
        createdAt: now,
        updatedAt: now,
        author,
      });
    });
  });

  describe('list', () => {
    it('pages the comments of the article newest first', async () => {
      queryBuilderMock.getManyAndCount.mockResolvedValue([[comment], 3]);

      const result = await service.list('viewer', article.slug, {
        limit: 5,
        offset: 10,
      });

      expect(queryBuilderMock.where).toHaveBeenCalledWith(
        'author.active = :active',
        { active: true },
      );
      expect(queryBuilderMock.andWhere).toHaveBeenCalledWith(
        'comment.articleId = :articleId',
        { articleId: 'a1' },
      );
      expect(queryBuilderMock.orderBy).toHaveBeenCalledWith(
        'comment.createdAt',
        'DESC',
      );
      expect(queryBuilderMock.addOrderBy).toHaveBeenCalledWith(
        'comment.id',
        'DESC',
      );
      expect(queryBuilderMock.offset).toHaveBeenCalledWith(10);
      expect(queryBuilderMock.limit).toHaveBeenCalledWith(5);
      expect(result.commentsCount).toBe(3);
      expect(result.comments).toEqual([
        { id: 'c1', body: 'Nice', createdAt: now, updatedAt: now, author },
      ]);
    });

    it('drops comments whose author is no longer active', async () => {
      queryBuilderMock.getManyAndCount.mockResolvedValue([[comment], 1]);
      authorsServiceMock.buildAuthors.mockResolvedValue(new Map());

      const result = await service.list('viewer', article.slug, {
        limit: 20,
        offset: 0,
      });

      expect(result.comments).toEqual([]);
    });
  });

  describe('remove', () => {
    it('deletes the comment of its author', async () => {
      queryBuilderMock.getOne.mockResolvedValue(comment);

      await service.remove('author', article.slug, 'c1');

      expect(queryBuilderMock.andWhere).toHaveBeenCalledWith(
        'comment.id = :commentId',
        { commentId: 'c1' },
      );
      expect(queryBuilderMock.andWhere).toHaveBeenCalledWith(
        'comment.articleId = :articleId',
        { articleId: 'a1' },
      );
      expect(repositoryMock.delete).toHaveBeenCalledWith({ id: 'c1' });
    });

    it('is a 403 for someone who is not the comment author', async () => {
      queryBuilderMock.getOne.mockResolvedValue(comment);

      await expect(
        service.remove('viewer', article.slug, 'c1'),
      ).rejects.toThrow(new ForbiddenException('articles.NOT_COMMENT_AUTHOR'));
      expect(repositoryMock.delete).not.toHaveBeenCalled();
    });

    it('is a 404 when the comment is not on the article', async () => {
      queryBuilderMock.getOne.mockResolvedValue(null);

      await expect(
        service.remove('author', article.slug, 'c1'),
      ).rejects.toThrow(new NotFoundException('articles.COMMENT_NOT_FOUND'));
      expect(repositoryMock.delete).not.toHaveBeenCalled();
    });
  });
});
