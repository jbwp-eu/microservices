import { cp, mkdir, writeFile } from 'node:fs/promises';

await mkdir('node_modules/@twoja-nazwa/common', { recursive: true });

await cp('common/dist', 'node_modules/@twoja-nazwa/common/dist', {
  recursive: true,
});

await writeFile(
  'node_modules/@twoja-nazwa/common/package.json',
  JSON.stringify({
    name: '@twoja-nazwa/common',
    type: 'module',
    main: 'dist/index.js',
    types: 'dist/index.d.ts',
    exports: {
      '.': {
        types: './dist/index.d.ts',
        import: './dist/index.js',
      },
    },
  }),
);
