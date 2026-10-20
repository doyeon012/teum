import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC = 'isPublic';
// 로그인 없이 부르는 곳: health, auth/google, internal(크론 가드가 따로 막음)
export const Public = () => SetMetadata(IS_PUBLIC, true);
