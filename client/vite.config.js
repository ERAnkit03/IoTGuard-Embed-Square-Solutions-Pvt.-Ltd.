export default { server: { port: 5173, proxy: { '/api': 'http://localhost:4000', '/realtime': { target: 'http://localhost:4000', ws: true } } }, esbuild: { jsx: 'automatic' } };
