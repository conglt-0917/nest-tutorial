import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { hashSync } from 'bcryptjs';
import { DataSource, DeepPartial } from 'typeorm';
import { Article } from '../../src/articles/article.entity.js';
import { Comment } from '../../src/articles/comment.entity.js';
import { Favorite } from '../../src/articles/favorite.entity.js';
import { Attachment } from '../../src/attachments/attachment.entity.js';
import {
  ATTACHABLE_TYPE,
  ATTACHMENT_KIND,
} from '../../src/attachments/attachments.constants.js';
import type { JwtPayload } from '../../src/auth/interfaces/jwt-payload.interface.js';
import { TokenBlacklistService } from '../../src/auth/token-blacklist.service.js';
import { TokenService } from '../../src/auth/token.service.js';
import { Follow } from '../../src/users/follow.entity.js';
import { User } from '../../src/users/user.entity.js';

export const SEED_PASSWORD = 'Secret123!';
const SEED_PASSWORD_HASH = hashSync(SEED_PASSWORD, 4);

let sequence = 0;
const next = () => ++sequence;

export async function seedUser(
  dataSource: DataSource,
  overrides: DeepPartial<User> = {},
): Promise<User> {
  const n = next();
  const repository = dataSource.getRepository(User);
  const saved = await repository.save(
    repository.create({
      email: `user-${n}@example.com`,
      password: SEED_PASSWORD_HASH,
      name: `User ${n}`,
      bio: null,
      active: true,
      ...overrides,
    }),
  );
  return repository.findOneByOrFail({ id: saved.id });
}

export async function seedArticle(
  dataSource: DataSource,
  author: Pick<User, 'id'>,
  overrides: DeepPartial<Article> = {},
): Promise<Article> {
  const n = next();
  const repository = dataSource.getRepository(Article);
  const saved = await repository.save(
    repository.create({
      slug: `article-${n}`,
      title: `Article ${n}`,
      description: `Description ${n}`,
      body: `Body ${n}`,
      authorId: author.id,
      ...overrides,
    }),
  );
  return repository.findOneByOrFail({ id: saved.id });
}

export function seedFollow(
  dataSource: DataSource,
  follower: Pick<User, 'id'>,
  following: Pick<User, 'id'>,
): Promise<Follow> {
  return dataSource
    .getRepository(Follow)
    .save({ followerId: follower.id, followingId: following.id });
}

export function seedFavorite(
  dataSource: DataSource,
  user: Pick<User, 'id'>,
  article: Pick<Article, 'id'>,
): Promise<Favorite> {
  return dataSource
    .getRepository(Favorite)
    .save({ userId: user.id, articleId: article.id });
}

export function seedComment(
  dataSource: DataSource,
  author: Pick<User, 'id'>,
  article: Pick<Article, 'id'>,
  body = `Comment ${next()}`,
): Promise<Comment> {
  return dataSource
    .getRepository(Comment)
    .save({ authorId: author.id, articleId: article.id, body });
}

export function seedAvatar(
  dataSource: DataSource,
  user: Pick<User, 'id'>,
): Promise<Attachment> {
  const id = randomUUID();
  return dataSource.getRepository(Attachment).save({
    id,
    attachableType: ATTACHABLE_TYPE.USER,
    attachableId: user.id,
    kind: ATTACHMENT_KIND.AVATAR,
    url: `/attachments/${id}`,
    fileName: 'avatar.png',
    mimeType: 'image/png',
    size: 68,
    storageKey: `${id}.png`,
  });
}

export async function accessTokenFor(
  app: INestApplication,
  user: Pick<User, 'id' | 'email'>,
): Promise<string> {
  return (await app.get(TokenService).issuePair(user)).accessToken;
}

export async function refreshTokenFor(
  app: INestApplication,
  user: Pick<User, 'id' | 'email'>,
): Promise<string> {
  return (await app.get(TokenService).issuePair(user)).refreshToken;
}

export async function revokeToken(
  app: INestApplication,
  token: string,
): Promise<void> {
  const { jti, exp } = app.get(JwtService).decode<JwtPayload>(token);
  await app.get(TokenBlacklistService).revoke(jti, exp);
}
