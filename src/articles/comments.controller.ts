import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import type { AuthUser } from '../auth/interfaces/jwt-payload.interface.js';
import { NoCache } from '../common/decorators/no-cache.decorator.js';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto.js';
import { CommentsService } from './comments.service.js';
import { CommentDto, CommentsListDto } from './dto/comment.dto.js';
import { CreateCommentDto } from './dto/create-comment.dto.js';

// sunlint-disable S037 -- anti-cache headers come from @NoCache(); the rule only detects res.header() calls
@ApiTags('comments')
@ApiBearerAuth()
@ApiUnauthorizedResponse()
@Controller('articles/:slug/comments')
export class CommentsController {
  constructor(private readonly commentsService: CommentsService) {}

  @Post()
  @NoCache()
  @ApiCreatedResponse({ type: CommentDto })
  @ApiBadRequestResponse({ description: 'Invalid body' })
  @ApiNotFoundResponse()
  create(
    @CurrentUser() authUser: AuthUser,
    @Param('slug') slug: string,
    @Body() dto: CreateCommentDto,
  ): Promise<CommentDto> {
    return this.commentsService.create(authUser.id, slug, dto.body);
  }

  @Get()
  @NoCache()
  @ApiOkResponse({ type: CommentsListDto })
  @ApiBadRequestResponse({ description: 'Invalid pagination' })
  @ApiNotFoundResponse()
  list(
    @CurrentUser() authUser: AuthUser,
    @Param('slug') slug: string,
    @Query() query: PaginationQueryDto,
  ): Promise<CommentsListDto> {
    return this.commentsService.list(authUser.id, slug, {
      limit: query.limit,
      offset: query.offset,
    });
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @NoCache()
  @ApiNoContentResponse()
  @ApiBadRequestResponse({ description: 'Invalid comment id' })
  @ApiForbiddenResponse({ description: 'Only the comment author can delete' })
  @ApiNotFoundResponse()
  remove(
    @CurrentUser() authUser: AuthUser,
    @Param('slug') slug: string,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<void> {
    return this.commentsService.remove(authUser.id, slug, id);
  }
}
