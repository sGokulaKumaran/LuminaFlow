import { MockAppServer } from './mock-app-server.ts';

export default async function globalSetup() {
  if (
    process.env.LUMINAFLOW_MOCK !== '1' ||
    process.env.LUMINAFLOW_BASE_URL ||
    process.env.LUMINAFLOW_CDP_URL
  ) {
    return async () => {};
  }

  const server = new MockAppServer();
  const { url } = await server.start();
  process.env.LUMINAFLOW_MOCK_URL = url;

  return async () => {
    delete process.env.LUMINAFLOW_MOCK_URL;
    await server.stop();
  };
}
