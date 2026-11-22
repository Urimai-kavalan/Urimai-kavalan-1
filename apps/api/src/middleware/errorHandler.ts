import { Request, Response, NextFunction } from 'express';
import { ZodError, ZodIssue } from 'zod';
import multer from 'multer';

export const errorHandler = (
  err: any,
  req: Request,
  res: Response,
  next: NextFunction
) => {
  // Handle validation errors
  if (err instanceof ZodError || err?.name === 'ZodError') {
    return res.status(400).json({
      error: 'Validation Error',
      details: (err.issues ?? err.errors).map((e: ZodIssue) => ({
        path: e.path.join('.'),
        message: e.message,
      })),
    });
  }

  // Handle document upload errors
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({
        error: 'File size exceeds the 10 MB limit',
      });
    }

    return res.status(400).json({
      error: 'Invalid document upload',
    });
  }

  // Handle unsupported document formats
  if (
    err?.message ===
    'Only PDF, JPG and PNG files are allowed'
  ) {
    return res.status(400).json({
      error: 'Only PDF, JPG and PNG files are allowed',
    });
  }

  // Log only the error message, not the raw error object
  console.error(
    `[Error] ${req.method} ${req.url}`,
    err?.message ?? String(err)
  );

  // Handle JWT errors
  if (
    err?.name === 'UnauthorizedError' ||
    err?.name === 'JsonWebTokenError'
  ) {
    return res.status(401).json({
      error: 'Invalid or missing authentication token',
    });
  }

  // Handle Prisma not found errors
  if (err?.code === 'P2025') {
    return res.status(404).json({
      error: 'Resource not found',
    });
  }

  // Fallback server error
  return res.status(500).json({
    error: 'Internal Server Error',
    message:
      process.env.NODE_ENV === 'development'
        ? err?.message
        : 'An unexpected error occurred',
  });
};