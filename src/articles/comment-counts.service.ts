import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../users/user.entity.js';
import { Comment } from './comment.entity.js';

@Injectable()
export class CommentCountsService {
  constructor(
    @InjectRepository(Comment)
    private readonly commentsRepository: Repository<Comment>,
  ) {}

  async countByArticleIds(articleIds: string[]): Promise<Map<string, number>> {
    if (articleIds.length === 0) return new Map();
    const rows = await this.commentsRepository
      .createQueryBuilder('comment')
      .innerJoin(User, 'author', 'author.id = comment.authorId')
      .select('comment.articleId', 'articleId')
      .addSelect('COUNT(*)', 'count')
      .where('comment.articleId IN (:...articleIds)', { articleIds })
      .andWhere('author.active = :active', { active: true })
      .groupBy('comment.articleId')
      .getRawMany<{ articleId: string; count: string }>();
    return new Map(rows.map((row) => [row.articleId, Number(row.count)]));
  }
}
