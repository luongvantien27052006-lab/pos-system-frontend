// POS FRONTEND  src/app/admin/about/page.tsx
// Bài "Giới thiệu quán" trên app — dùng chung màn quản lý với Tin tức.

import { NewsAdmin } from '../news/news-admin';

export default function AdminAboutPage() {
  return <NewsAdmin kind="ABOUT" />;
}
