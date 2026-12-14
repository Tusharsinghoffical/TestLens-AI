import {
  OpenAPIRegistry,
  OpenApiGeneratorV3,
  extendZodWithOpenApi,
} from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import {
  createSessionSchema,
  issueUpdateSchema,
  listQuerySchema,
  registerAssetSchema,
} from '@testlens/shared';

extendZodWithOpenApi(z);

export function generateOpenApiDocument(): Record<string, unknown> {
  const registry = new OpenAPIRegistry();

  registry.registerComponent('securitySchemes', 'bearerAuth', {
    type: 'http',
    scheme: 'bearer',
    bearerFormat: 'JWT',
  });

  const SessionCreateBody = registry.register('CreateSessionInput', createSessionSchema);
  const AssetRegisterBody = registry.register('RegisterAssetInput', registerAssetSchema);
  const IssuePatchBody = registry.register('IssueUpdateInput', issueUpdateSchema);
  const SessionListQuery = registry.register('ListQueryInput', listQuerySchema);

  const SessionIdParam = z.object({ id: z.string().uuid() });

  registry.registerPath({
    method: 'get',
    path: '/api/health',
    summary: 'Health check',
    responses: {
      200: { description: 'Service and database health status' },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/sessions',
    summary: 'List QA sessions',
    security: [{ bearerAuth: [] }],
    request: { query: SessionListQuery },
    responses: {
      200: { description: 'Paginated list of sessions' },
      401: { description: 'Unauthorized' },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/sessions',
    summary: 'Create a new QA session (consent required)',
    security: [{ bearerAuth: [] }],
    request: {
      body: {
        content: {
          'application/json': { schema: SessionCreateBody },
        },
      },
    },
    responses: {
      200: { description: 'Created session' },
      422: { description: 'Validation error' },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/sessions/{id}',
    summary: 'Get session by ID',
    security: [{ bearerAuth: [] }],
    request: { params: SessionIdParam },
    responses: {
      200: { description: 'Session details' },
      404: { description: 'Not found' },
    },
  });

  registry.registerPath({
    method: 'delete',
    path: '/api/sessions/{id}',
    summary: 'Hard-delete session and associated storage assets',
    security: [{ bearerAuth: [] }],
    request: { params: SessionIdParam },
    responses: {
      200: { description: 'Deleted' },
      404: { description: 'Not found' },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/sessions/{id}/assets',
    summary: 'Register an uploaded session asset',
    security: [{ bearerAuth: [] }],
    request: {
      params: SessionIdParam,
      body: {
        content: {
          'application/json': { schema: AssetRegisterBody },
        },
      },
    },
    responses: {
      200: { description: 'Asset registered' },
      413: { description: 'Organization storage quota exceeded' },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/sessions/{id}/analyze',
    summary: 'Trigger AI analysis pipeline (rate-limited)',
    security: [{ bearerAuth: [] }],
    request: { params: SessionIdParam },
    responses: {
      200: { description: 'Analysis job started or existing job returned' },
      429: { description: 'Rate limit exceeded' },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/sessions/{id}/signed-url',
    summary: 'Generate 5-minute signed URL for a session asset',
    security: [{ bearerAuth: [] }],
    request: {
      params: SessionIdParam,
      query: z.object({ assetId: z.string().uuid() }),
    },
    responses: {
      200: { description: 'Signed URL returned' },
      404: { description: 'Asset not found' },
    },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/issues/{id}',
    summary: 'Update issue status (open, confirmed, dismissed, fixed)',
    security: [{ bearerAuth: [] }],
    request: {
      params: SessionIdParam,
      body: {
        content: {
          'application/json': { schema: IssuePatchBody },
        },
      },
    },
    responses: {
      200: { description: 'Updated issue' },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/reports/{id}/export',
    summary: 'Export session report as Markdown or PDF',
    security: [{ bearerAuth: [] }],
    request: {
      params: SessionIdParam,
      query: z.object({ format: z.enum(['md', 'pdf']).default('md') }),
    },
    responses: {
      200: { description: 'Report export' },
      429: { description: 'Rate limit exceeded' },
    },
  });

  const generator = new OpenApiGeneratorV3(registry.definitions);
  return generator.generateDocument({
    openapi: '3.0.3',
    info: {
      title: 'TestLens AI API',
      version: '0.1.0',
      description: 'API for QA session recording, evidence management, and AI bug analysis.',
    },
    servers: [{ url: '/' }],
  }) as unknown as Record<string, unknown>;
}
