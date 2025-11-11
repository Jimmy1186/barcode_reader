module.exports = {
  apps: [
    {
      name: 'barcode',
      script: './dist/main.js',
      max_memory_restart: '1000M',
      restart_delay: 60000,
    },
  ],
};
