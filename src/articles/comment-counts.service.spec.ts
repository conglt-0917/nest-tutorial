import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Comment } from './comment.entity.js';
import { CommentCountsService } from './comment-counts.service.js';

describe('CommentCountsService', () => {
  const queryBuilderMock = {
    innerJoin: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    addSelect: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    groupBy: vi.fn().mockReturnThis(),
    getRawMany: vi.fn(),
  };
  const repositoryMock = {
    createQueryBuilder: vi.fn(() => queryBuilderMock),
  };
  let service: CommentCountsService;

  beforeEach(async () => {
    vi.clearAllMocks();
    const moduleRef: TestingModule = await Test.createTestingModule({
      providers: [
        CommentCountsService,
        { provide: getRepositoryToken(Comment), useValue: repositoryMock },
      ],
    }).compile();
    service = moduleRef.get(CommentCountsService);
  });

  it('counts comments by active users grouped by article', async () => {
    queryBuilderMock.getRawMany.mockResolvedValue([
      { articleId: 'a1', count: '3' },
      { articleId: 'a2', count: '1' },
    ]);

    const result = await service.countByArticleIds(['a1', 'a2', 'a3']);

    expect(queryBuilderMock.where).toHaveBeenCalledWith(
      'comment.articleId IN (:...articleIds)',
      { articleIds: ['a1', 'a2', 'a3'] },
    );
    expect(queryBuilderMock.andWhere).toHaveBeenCalledWith(
      'author.active = :active',
      { active: true },
    );
    expect(queryBuilderMock.groupBy).toHaveBeenCalledWith('comment.articleId');
    expect(result).toEqual(
      new Map([
        ['a1', 3],
        ['a2', 1],
      ]),
    );
  });

  it('skips the query for an empty list', async () => {
    const result = await service.countByArticleIds([]);

    expect(result.size).toBe(0);
    expect(repositoryMock.createQueryBuilder).not.toHaveBeenCalled();
  });
});
