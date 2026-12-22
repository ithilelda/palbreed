import { createRouter, createWebHistory } from 'vue-router'
import FromOwnedView from '@/views/FromOwnedView.vue'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'from-owned',
      component: FromOwnedView,
    },
    {
      path: '/from-owned',
      redirect: '/',
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/',
    },
  ],
  scrollBehavior: () => ({ top: 0 }),
})

export default router
