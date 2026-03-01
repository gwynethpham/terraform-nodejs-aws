import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import { Request, Response } from 'express';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const { method, url } = http.getRequest<Request>();
    const startedAt = Date.now();

    return next.handle().pipe(
      tap({
        next: () => {
          const { statusCode } = http.getResponse<Response>();
          this.logger.log(`[${method}] ${url} ${statusCode} - ${Date.now() - startedAt}ms`);
        },
        error: (err: { status?: number }) => {
          this.logger.warn(`[${method}] ${url} ${err?.status ?? 500} - ${Date.now() - startedAt}ms`);
        },
      }),
    );
  }
}
