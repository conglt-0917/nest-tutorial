import { Test, TestingModule } from '@nestjs/testing';
import {
  ATTACHABLE_TYPE,
  ATTACHMENT_KIND,
} from '../attachments/attachments.constants.js';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { FollowsService } from '../users/follows.service.js';
import { UsersService } from '../users/users.service.js';
import { AuthorsService } from './authors.service.js';

describe('AuthorsService', () => {
  const usersServiceMock = { findActiveByIds: vi.fn() };
  const followsServiceMock = { findFollowingIds: vi.fn() };
  const attachmentsServiceMock = { findUrls: vi.fn() };
  let service: AuthorsService;

  beforeEach(async () => {
    vi.clearAllMocks();
    usersServiceMock.findActiveByIds.mockResolvedValue([]);
    followsServiceMock.findFollowingIds.mockResolvedValue(new Set());
    attachmentsServiceMock.findUrls.mockResolvedValue(new Map());
    const moduleRef: TestingModule = await Test.createTestingModule({
      providers: [
        AuthorsService,
        { provide: UsersService, useValue: usersServiceMock },
        { provide: FollowsService, useValue: followsServiceMock },
        { provide: AttachmentsService, useValue: attachmentsServiceMock },
      ],
    }).compile();
    service = moduleRef.get(AuthorsService);
  });

  it('builds the author view keyed by id with following and avatar', async () => {
    usersServiceMock.findActiveByIds.mockResolvedValue([
      { id: 'a', name: 'Alice', bio: 'Hi' },
      { id: 'b', name: 'Bob', bio: null },
    ]);
    followsServiceMock.findFollowingIds.mockResolvedValue(new Set(['a']));
    attachmentsServiceMock.findUrls.mockResolvedValue(
      new Map([['b', '/attachments/b']]),
    );

    const result = await service.buildAuthors('viewer', ['a', 'b']);

    expect(result.get('a')).toEqual({
      id: 'a',
      name: 'Alice',
      bio: 'Hi',
      avatarUrl: null,
      following: true,
    });
    expect(result.get('b')).toEqual({
      id: 'b',
      name: 'Bob',
      bio: null,
      avatarUrl: '/attachments/b',
      following: false,
    });
  });

  it('looks up each author once', async () => {
    await service.buildAuthors('viewer', ['a', 'a', 'b']);

    expect(usersServiceMock.findActiveByIds).toHaveBeenCalledWith(['a', 'b']);
    expect(followsServiceMock.findFollowingIds).toHaveBeenCalledWith('viewer', [
      'a',
      'b',
    ]);
    expect(attachmentsServiceMock.findUrls).toHaveBeenCalledWith(
      ATTACHABLE_TYPE.USER,
      ['a', 'b'],
      ATTACHMENT_KIND.AVATAR,
    );
  });

  it('leaves out authors that are not active', async () => {
    usersServiceMock.findActiveByIds.mockResolvedValue([]);

    const result = await service.buildAuthors('viewer', ['gone']);

    expect(result.size).toBe(0);
  });
});
