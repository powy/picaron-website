// Scaleway Serverless Function entry point of the back-office API (BO-R2).
// Bundled by `npm run build:functions` into functions/dist/admin/handler.js,
// deployed by infra/terraform/admin.tf.

interface ScalewayEvent {
  httpMethod: string;
  path: string;
  queryStringParameters?: Record<string, string> | null;
  headers?: Record<string, string | undefined>;
}

export async function handle(event: ScalewayEvent): Promise<{
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}> {
  void event;
  throw new Error('not implemented');
}
