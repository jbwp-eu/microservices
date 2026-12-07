import type { NextConfig } from 'next';

const inCluster = process.env.GITTIX_CLUSTER_DEV === 'true';
const clusterIngressHost = process.env.INTERNAL_INGRESS_HOST;

const config: NextConfig = {
  output: process.env.BUILD_STANDALONE === 'true' ? 'standalone' : undefined,
  outputFileTracingRoot: process.cwd(),
  turbopack: { root: process.cwd() },
  experimental: { cpus: 1 },
  ...(clusterIngressHost ? { allowedDevOrigins: [clusterIngressHost] } : {}),
  async rewrites() {
    if (process.env.NODE_ENV !== 'development') {
      return [];
    }
    const base = inCluster
      ? 'http://ingress-nginx-controller.ingress-nginx.svc.cluster.local'
      : 'http://localhost';
    const port = (n: string) => (inCluster ? base : `${base}:${n}`);
    return {
      beforeFiles: [
        {
          source: '/api/users/:path*',
          destination: `${port('3001')}/api/users/:path*`,
        },
        {
          source: '/api/tickets/:path*',
          destination: `${port('3002')}/api/tickets/:path*`,
        },
        {
          source: '/api/orders/:path*',
          destination: `${port('3003')}/api/orders/:path*`,
        },
        {
          source: '/api/payments/:path*',
          destination: `${port('3004')}/api/payments/:path*`,
        },
      ],
    };
  },
};

export default config;
