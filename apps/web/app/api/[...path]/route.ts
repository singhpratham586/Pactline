import {handle} from '../../../../api'
export const runtime='nodejs'
export const dynamic='force-dynamic'
export const GET = (request:Request) => handle(request)
export const POST = GET
