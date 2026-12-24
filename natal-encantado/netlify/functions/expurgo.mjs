import { purge } from '../../lib/worker.js'
// LGPD: apaga dados pessoais e vídeos vencidos, uma vez por dia.
export default async () => { console.log('expurgo', await purge()) }
export const config = { schedule: '17 11 * * *' }
