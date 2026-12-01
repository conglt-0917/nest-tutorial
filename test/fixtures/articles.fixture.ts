import { DataSource } from 'typeorm';
import { Article } from '../../src/articles/article.entity.js';
import { Attachment } from '../../src/attachments/attachment.entity.js';
import { User } from '../../src/users/user.entity.js';
import {
  seedArticle,
  seedAvatar,
  seedComment,
  seedFavorite,
  seedFollow,
  seedUser,
} from '../support/factories.js';

export interface ArticlesWorld {
  users: { alice: User; bob: User; carol: User; dave: User };
  articles: {
    aliceOld: Article;
    aliceNew: Article;
    carolPost: Article;
    daveDraft: Article;
  };
  aliceAvatar: Attachment;
}

const T0 = new Date('2026-01-01T00:00:00.000Z').getTime();
const at = (minutes: number) => new Date(T0 + minutes * 60_000);

export async function seedArticlesWorld(
  dataSource: DataSource,
): Promise<ArticlesWorld> {
  const [alice, bob, carol, dave] = await Promise.all([
    seedUser(dataSource, {
      email: 'alice@example.com',
      name: 'Alice',
      bio: 'Writes about dragons',
    }),
    seedUser(dataSource, { email: 'bob@example.com', name: 'Bob' }),
    seedUser(dataSource, { email: 'carol@example.com', name: 'Carol' }),
    seedUser(dataSource, {
      email: 'dave@example.com',
      name: 'Dave',
      active: false,
    }),
  ]);

  const [aliceOld, aliceNew, carolPost, daveDraft] = await Promise.all([
    seedArticle(dataSource, alice, {
      slug: 'alice-old',
      title: 'Alice old',
      description: 'Alice old description',
      body: 'Alice old body',
      createdAt: at(0),
      updatedAt: at(0),
    }),
    seedArticle(dataSource, alice, {
      slug: 'alice-new',
      title: 'Alice new',
      description: 'Alice new description',
      body: 'Alice new body',
      createdAt: at(1),
      updatedAt: at(1),
    }),
    seedArticle(dataSource, carol, {
      slug: 'carol-post',
      title: 'Carol post',
      description: 'Carol post description',
      body: 'Carol post body',
      createdAt: at(2),
      updatedAt: at(2),
    }),
    seedArticle(dataSource, dave, {
      slug: 'dave-draft',
      title: 'Dave draft',
      description: 'Dave draft description',
      body: 'Dave draft body',
      createdAt: at(3),
      updatedAt: at(3),
    }),
  ]);

  const [aliceAvatar] = await Promise.all([
    seedAvatar(dataSource, alice),
    seedFollow(dataSource, bob, alice),
    seedFollow(dataSource, bob, dave),
    seedFavorite(dataSource, carol, aliceOld),
    seedFavorite(dataSource, dave, aliceOld),
    seedFavorite(dataSource, bob, carolPost),
    seedComment(dataSource, bob, aliceOld),
    seedComment(dataSource, dave, aliceOld),
  ]);

  return {
    users: { alice, bob, carol, dave },
    articles: { aliceOld, aliceNew, carolPost, daveDraft },
    aliceAvatar,
  };
}
