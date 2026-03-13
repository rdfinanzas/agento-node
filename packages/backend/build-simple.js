const { execSync } = require('child_process');

console.log('🔨 Compilando TypeScript...');

try {
  execSync('npx tsc', { stdio: 'inherit' });
  console.log('✅ Compilación exitosa');
} catch (error) {
  console.error('❌ Error de compilación:', error.message);
  process.exit(1);
}
