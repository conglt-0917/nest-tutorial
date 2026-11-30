import { ApiProperty } from '@nestjs/swagger';
import { ArticleAuthorDto } from './article.dto.js';

export class CommentDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'Great article!' })
  body: string;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;

  @ApiProperty({ type: ArticleAuthorDto })
  author: ArticleAuthorDto;
}

export class CommentsListDto {
  @ApiProperty({ type: [CommentDto] })
  comments: CommentDto[];

  @ApiProperty()
  commentsCount: number;
}
