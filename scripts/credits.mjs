import {readFileSync,writeFileSync} from 'node:fs'
const read=f=>readFileSync(f,'utf-8')
const notices=['GLB Parts Studio – third-party notices']
for(const name of ['react','react-dom','scheduler','three','lucide-react','fflate','@fontsource/ibm-plex-sans-thai'])notices.push(name+'\n'+read('node_modules/'+name+'/LICENSE'))
notices.push('Inter\n'+read('src/font/LICENSE'), 'Neko Animator\n'+read('src/neko/LICENSE'), 'meshoptimizer\n'+read('node_modules/meshoptimizer/LICENSE.md'), 'Google Draco and Basis Universal transcoder distributed with Three.js\n'+read('node_modules/typescript/LICENSE.txt').split('END OF TERMS AND CONDITIONS')[0]+'END OF TERMS AND CONDITIONS')
const credits=notices.join('\n\n')
const file='dist/index.html'
const html=read(file)
if(!html.includes('id="third-party-notices"')){
 writeFileSync(file,html.replace('</body>','<template id="third-party-notices"><pre>'+credits.replaceAll('&','&amp;').replaceAll('<','&lt;')+'</pre></template></body>'))
}
