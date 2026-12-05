import type { UserRole } from '@mergedialix/shared';

export interface AuthenticatedContext {
  userId: string;
  companyId: string;
  role: UserRole;
}

declare global {
  namespace Express {
    interface Request {
      userId?: string;
      companyId?: string;
      role?: UserRole;
      auth?: AuthenticatedContext;
    }
  }
}

export {};
