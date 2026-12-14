export const photosEndpoint = '/api/photos';
export const photoLimit = 100;
export const photoBytes = 3 * 1024 * 1024;

export interface PhotoLibrary {
  photos: string[];
  removed: string[];
  uploadKey: string;
}
