export interface BaldCatApp {
  id: string;
  name: string;
  zipName: string;
  description: string;
  sizeMB: number;
  addedDate: string;
  downloadUrl?: string;
  hasFile: boolean;
}

export interface RepoComment {
  id: string;
  name: string;
  comment: string;
  date: string;
}

export type ActiveTab = 'apps' | 'baldcat' | 'publish';
