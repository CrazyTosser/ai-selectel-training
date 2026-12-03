module.exports = {
  apps: [
    {
      name: 'game-server',
      cwd: './server',
      script: 'src/index.js',
      node_args: '--watch',
      env: { PORT: 3000, NODE_ENV: 'development' }
    },
    {
      name: 'game-client',
      cwd: './client',
      script: 'npm',
      args: 'run dev'
    }
  ]
}
