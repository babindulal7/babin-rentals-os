import fs from 'fs';

const content = fs.readFileSync('scripts/e2e-lifecycle.mjs', 'utf8');

const newContent = content.replace(
  "await refuses(\n          'Client cannot attach proof',",
  `console.log('DEBUG: Running Client test');\n          await refuses(\n          'Client cannot attach proof',`
).replace(
  "await as('Manager', async () => {\n        const res = await one(\`select delivery_attach_proof(\$1, \$2, \$3, \$4) as job_id\`, [",
  `console.log('DEBUG: Running Manager test');\n        await as('Manager', async () => {\n        const res = await one(\`select delivery_attach_proof(\$1, \$2, \$3, \$4) as job_id\`, [`
);

fs.writeFileSync('scripts/e2e-lifecycle.mjs', newContent);
console.log('Patched 2');