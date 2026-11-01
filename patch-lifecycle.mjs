import fs from 'fs';

const content = fs.readFileSync('scripts/e2e-lifecycle.mjs', 'utf8');

const newContent = content.replace(
  "// 1. Client cannot attach proof",
  `// DEBUG: Check function definition
      const funcCheck = await one(\`SELECT prosecdef FROM pg_proc WHERE proname = 'delivery_attach_proof'\`);
      console.log('DEBUG: delivery_attach_proof prosecdef =', funcCheck);

      // 1. Client cannot attach proof`
);

fs.writeFileSync('scripts/e2e-lifecycle.mjs', newContent);
console.log('Patched');