import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
} from '@nestjs/common';
import { errorDetails } from './error-details';

@Catch(HttpException)
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: HttpException, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<{ status: (code: number) => { json: (body: unknown) => void } }>();
    const statusCode = exception.getStatus();
    const exceptionResponse = exception.getResponse();

    const message =
      typeof exceptionResponse === 'string'
        ? exceptionResponse
        : (exceptionResponse as Record<string, unknown>)['message'] ??
          exception.message;

    response.status(statusCode).json({
      success: false,
      error: {
        code: exception.name.replace('Exception', '').toUpperCase(),
        message,
        statusCode,
        ...errorDetails(exceptionResponse),
      },
      timestamp: new Date().toISOString(),
    });
  }
}
