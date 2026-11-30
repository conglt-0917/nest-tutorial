import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { i18nValidationMessage } from 'nestjs-i18n';
import { trimString } from '../../common/utils/string.util.js';
import { COMMENT_BODY_MAX_LENGTH } from '../articles.constants.js';

export class CreateCommentDto {
  @ApiProperty({
    example: 'Great article!',
    maxLength: COMMENT_BODY_MAX_LENGTH,
  })
  @Transform(({ value }: { value: unknown }) => trimString(value))
  @IsString({ message: i18nValidationMessage('validation.IS_STRING') })
  @IsNotEmpty({ message: i18nValidationMessage('validation.NOT_EMPTY') })
  @MaxLength(COMMENT_BODY_MAX_LENGTH, {
    message: i18nValidationMessage('validation.MAX_LENGTH'),
  })
  body: string;
}
