import {z} from 'zod';

export const PROFILE_PHOTO_MAX_BYTES=320*1024;
export const profilePhotoSchema=z.object({
 image:z.string().max(440000).regex(/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/),
}).strict();
