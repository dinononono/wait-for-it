// Stage a static, directly openable copy. Publishing is a separate, manual step.
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'

mkdirSync('docs', { recursive: true })
copyFileSync('portable/Wait for It.html', 'docs/index.html')
copyFileSync('dist/THIRD_PARTY.txt', 'docs/THIRD_PARTY.txt')
writeFileSync('docs/.nojekyll', '')
console.log('Prepared docs/index.html for a local preview or a static host.')
