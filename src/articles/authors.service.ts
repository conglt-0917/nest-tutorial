import { Injectable } from '@nestjs/common';
import {
  ATTACHABLE_TYPE,
  ATTACHMENT_KIND,
} from '../attachments/attachments.constants.js';
import { AttachmentsService } from '../attachments/attachments.service.js';
import { FollowsService } from '../users/follows.service.js';
import { UsersService } from '../users/users.service.js';
import { ArticleAuthorDto } from './dto/article.dto.js';

@Injectable()
export class AuthorsService {
  constructor(
    private readonly usersService: UsersService,
    private readonly followsService: FollowsService,
    private readonly attachmentsService: AttachmentsService,
  ) {}

  async buildAuthors(
    viewerId: string,
    authorIds: string[],
  ): Promise<Map<string, ArticleAuthorDto>> {
    const ids = [...new Set(authorIds)];
    const [authors, followingIds, avatarUrls] = await Promise.all([
      this.usersService.findActiveByIds(ids),
      this.followsService.findFollowingIds(viewerId, ids),
      this.attachmentsService.findUrls(
        ATTACHABLE_TYPE.USER,
        ids,
        ATTACHMENT_KIND.AVATAR,
      ),
    ]);
    return new Map(
      authors.map((author) => [
        author.id,
        Object.assign(new ArticleAuthorDto(), {
          id: author.id,
          name: author.name,
          bio: author.bio,
          avatarUrl: avatarUrls.get(author.id) ?? null,
          following: followingIds.has(author.id),
        }),
      ]),
    );
  }
}
