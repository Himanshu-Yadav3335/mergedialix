const esbuild = require('esbuild');

module.exports = {
  process(sourceText, sourcePath) {
    const result = esbuild.transformSync(sourceText, {
      loader: 'ts',
      format: 'cjs',
      target: 'node20',
      sourcefile: sourcePath,
      sourcemap: 'inline',
    });
    return {
      code: result.code,
      map: result.map,
    };
  },
};
