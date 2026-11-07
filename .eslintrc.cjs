module.exports = {
  extends: ['next/core-web-vitals'],
  settings: {
    react: {
      version: 'detect',
    },
  },
  rules: {
    '@next/next/no-img-element': 'off',
  },
  ignorePatterns: ['dist/', '.next/', 'node_modules/', 'docs/'],
};
