import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { apiError } from '../common/errors.js';
import type { AuthedRequest } from './auth.guard.js';
import { ROLES } from './roles.decorator.js';

// AuthGuard 뒤에 돈다(req.user 있음). @Roles 가 없으면 통과.
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<Array<'admin'> | undefined>(ROLES, [context.getHandler(), context.getClass()]);
    if (!roles?.length) return true;
    const user = context.switchToHttp().getRequest<AuthedRequest>().user;
    if (!user || !roles.includes(user.role as 'admin')) throw apiError('NOT_FOUND');
    return true;
  }
}
