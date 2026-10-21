import { SetMetadata } from '@nestjs/common';

export const ROLES = 'roles';
// 관리자 API: @Roles('admin'). 아니면 404 (API 1-6 — 있다는 것도 안 알림)
export const Roles = (...roles: Array<'admin'>) => SetMetadata(ROLES, roles);
