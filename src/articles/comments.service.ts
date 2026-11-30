import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import { Repository, SelectQueryBuilder } from 'typeorm';
import { User } from '../users/user.entity.js';
import { UsersService } from '../users/users.service.js';
import { Article } from './article.entity.js';
import { ArticlesService } from './articles.service.js';
import { AuthorsService } from './authors.service.js';
import { Comment } from './comment.entity.js';
import { CommentDto, CommentsListDto } from './dto/comment.dto.js';
import type { Pagination } from './interfaces/article-filters.interface.js';

@Injectable()
export class CommentsService {
  constructor(
    @InjectRepository(Comment)
    private readonly commentsRepository: Repository<Comment>,
    private readonly usersService: UsersService,
    private readonly articlesService: ArticlesService,
    private readonly authorsService: AuthorsService,
    private readonly i18n: I18nService,
  ) {}

  async create(
    viewerId: string,
    slug: string,
    body: string,
  ): Promise<CommentDto> {
    const article = await this.getArticleForActiveViewer(viewerId, slug);
    const comment = await this.commentsRepository.save(
      this.commentsRepository.create({
        body,
        articleId: article.id,
        authorId: viewerId,
      }),
    );
    const [view] = await this.buildViews(viewerId, [comment]);
    if (!view) throw this.notFound();
    return view;
  }

  async list(
    viewerId: string,
    slug: string,
    pagination: Pagination,
  ): Promise<CommentsListDto> {
    const article = await this.getArticleForActiveViewer(viewerId, slug);
    const [comments, commentsCount] = await this.activeAuthorQuery()
      .andWhere('comment.articleId = :articleId', { articleId: article.id })
      .orderBy('comment.createdAt', 'DESC')
      .addOrderBy('comment.id', 'DESC')
      .offset(pagination.offset)
      .limit(pagination.limit)
      .getManyAndCount();
    return Object.assign(new CommentsListDto(), {
      comments: await this.buildViews(viewerId, comments),
      commentsCount,
    });
  }

  async remove(
    viewerId: string,
    slug: string,
    commentId: string,
  ): Promise<void> {
    const article = await this.getArticleForActiveViewer(viewerId, slug);
    const comment = await this.activeAuthorQuery()
      .andWhere('comment.id = :commentId', { commentId })
      .andWhere('comment.articleId = :articleId', { articleId: article.id })
      .getOne();
    if (!comment) throw this.notFound();
    if (comment.authorId !== viewerId) {
      throw new ForbiddenException(this.i18n.t('articles.NOT_COMMENT_AUTHOR'));
    }
    await this.commentsRepository.delete({ id: comment.id });
  }

  private async getArticleForActiveViewer(
    viewerId: string,
    slug: string,
  ): Promise<Article> {
    const [viewer, article] = await Promise.allSettled([
      this.usersService.getActiveUser(viewerId),
      this.articlesService.getBySlug(slug),
    ]);
    if (viewer.status === 'rejected') throw viewer.reason;
    if (article.status === 'rejected') throw article.reason;
    return article.value;
  }

  private activeAuthorQuery(): SelectQueryBuilder<Comment> {
    return this.commentsRepository
      .createQueryBuilder('comment')
      .innerJoin(User, 'author', 'author.id = comment.authorId')
      .where('author.active = :active', { active: true });
  }

  private async buildViews(
    viewerId: string,
    comments: Comment[],
  ): Promise<CommentDto[]> {
    const authors = await this.authorsService.buildAuthors(
      viewerId,
      comments.map((comment) => comment.authorId),
    );
    return comments.flatMap((comment) => {
      const author = authors.get(comment.authorId);
      if (!author) return [];
      return Object.assign(new CommentDto(), {
        id: comment.id,
        body: comment.body,
        createdAt: comment.createdAt,
        updatedAt: comment.updatedAt,
        author,
      });
    });
  }

  private notFound(): NotFoundException {
    return new NotFoundException(this.i18n.t('articles.COMMENT_NOT_FOUND'));
  }
}
