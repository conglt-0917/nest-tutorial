import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AttachmentsModule } from '../attachments/attachments.module.js';
import { UsersModule } from '../users/users.module.js';
import { Article } from './article.entity.js';
import { ArticlesController } from './articles.controller.js';
import { ArticlesService } from './articles.service.js';
import { AuthorsService } from './authors.service.js';
import { CommentCountsService } from './comment-counts.service.js';
import { Comment } from './comment.entity.js';
import { CommentsController } from './comments.controller.js';
import { CommentsService } from './comments.service.js';
import { Favorite } from './favorite.entity.js';
import { FavoritesService } from './favorites.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Article, Favorite, Comment]),
    UsersModule,
    AttachmentsModule,
  ],
  controllers: [ArticlesController, CommentsController],
  providers: [
    ArticlesService,
    FavoritesService,
    AuthorsService,
    CommentsService,
    CommentCountsService,
  ],
})
export class ArticlesModule {}
