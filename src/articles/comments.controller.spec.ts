import { ParseUUIDPipe } from '@nestjs/common';
import {
  HEADERS_METADATA,
  ROUTE_ARGS_METADATA,
} from '@nestjs/common/constants.js';
import { Test, TestingModule } from '@nestjs/testing';
import { IS_PUBLIC_KEY } from '../auth/decorators/public.decorator.js';
import type { AuthUser } from '../auth/interfaces/jwt-payload.interface.js';
import { CommentsController } from './comments.controller.js';
import { CommentsService } from './comments.service.js';

describe('CommentsController', () => {
  const authUser: AuthUser = {
    id: 'u1',
    email: 'user@example.com',
    jti: 'jti-1',
    exp: 2,
  };
  const commentsServiceMock = {
    create: vi.fn(),
    list: vi.fn(),
    remove: vi.fn(),
  };
  let controller: CommentsController;

  beforeEach(async () => {
    vi.clearAllMocks();
    const moduleRef: TestingModule = await Test.createTestingModule({
      controllers: [CommentsController],
      providers: [{ provide: CommentsService, useValue: commentsServiceMock }],
    }).compile();
    controller = moduleRef.get(CommentsController);
  });

  it('create passes the viewer, the slug and the body', async () => {
    const created = { id: 'c1' };
    commentsServiceMock.create.mockResolvedValue(created);

    await expect(
      controller.create(authUser, 'my-slug', { body: 'Nice' }),
    ).resolves.toBe(created);
    expect(commentsServiceMock.create).toHaveBeenCalledWith(
      'u1',
      'my-slug',
      'Nice',
    );
  });

  it('list passes the viewer, the slug and pagination', async () => {
    const page = { comments: [], commentsCount: 0 };
    commentsServiceMock.list.mockResolvedValue(page);

    await expect(
      controller.list(authUser, 'my-slug', { limit: 5, offset: 10 }),
    ).resolves.toBe(page);
    expect(commentsServiceMock.list).toHaveBeenCalledWith('u1', 'my-slug', {
      limit: 5,
      offset: 10,
    });
  });

  it('remove delegates to the service', async () => {
    commentsServiceMock.remove.mockResolvedValue(undefined);

    await expect(
      controller.remove(authUser, 'my-slug', 'c1'),
    ).resolves.toBeUndefined();
    expect(commentsServiceMock.remove).toHaveBeenCalledWith(
      'u1',
      'my-slug',
      'c1',
    );
  });

  describe('route metadata', () => {
    const handlers = ['create', 'list', 'remove'] as const;

    it.each(handlers)('%s is not public', (name) => {
      const handler = CommentsController.prototype[name];

      expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBeUndefined();
    });

    it.each(handlers)('%s is never cached', (name) => {
      const headers = Reflect.getMetadata(
        HEADERS_METADATA,
        CommentsController.prototype[name],
      ) as { name: string; value: string }[];

      expect(headers.map((header) => header.name)).toEqual(
        expect.arrayContaining(['Cache-Control', 'Pragma', 'Expires']),
      );
    });

    it('remove validates the id with ParseUUIDPipe', () => {
      const args = Reflect.getMetadata(
        ROUTE_ARGS_METADATA,
        CommentsController,
        'remove',
      ) as Record<string, { data?: string; pipes: unknown[] }>;
      const idArg = Object.values(args).find((arg) => arg.data === 'id');

      expect(idArg?.pipes).toEqual([expect.any(ParseUUIDPipe)]);
    });
  });
});
