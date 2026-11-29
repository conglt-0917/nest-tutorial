import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { COMMENT_BODY_MAX_LENGTH } from '../articles.constants.js';
import { CreateCommentDto } from './create-comment.dto.js';

async function check(plain: Record<string, unknown>) {
  const instance = plainToInstance(CreateCommentDto, plain);
  const errors = await validate(instance, { whitelist: true });
  const failed: Record<string, string[]> = {};
  for (const error of errors) {
    failed[error.property] = Object.keys(error.constraints ?? {});
  }
  return { instance, failed };
}

describe('CreateCommentDto', () => {
  it('accepts a body, trimmed', async () => {
    const { instance, failed } = await check({ body: '  Nice  ' });

    expect(failed).toEqual({});
    expect(instance.body).toBe('Nice');
  });

  it('requires the body', async () => {
    const { failed } = await check({});

    expect(failed.body).toEqual(
      expect.arrayContaining(['isNotEmpty', 'isString']),
    );
  });

  it('rejects a blank body', async () => {
    const { failed } = await check({ body: '   ' });

    expect(failed.body).toEqual(['isNotEmpty']);
  });

  it('rejects a non-string body', async () => {
    const { failed } = await check({ body: 42 });

    expect(failed.body).toContain('isString');
  });

  it('rejects a body over the max length', async () => {
    const { failed } = await check({
      body: 'a'.repeat(COMMENT_BODY_MAX_LENGTH + 1),
    });

    expect(failed.body).toEqual(['maxLength']);
  });

  it('accepts a body at the max length', async () => {
    const { failed } = await check({
      body: 'a'.repeat(COMMENT_BODY_MAX_LENGTH),
    });

    expect(failed).toEqual({});
  });
});
