import { createRouter, createWebHistory } from 'vue-router'
import PlannerView from '@/views/PlannerView.vue'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'from-owned',
      component: PlannerView,
      props: { mode: 'owned' },
    },
    {
      path: '/with-wild',
      name: 'with-wild',
      component: PlannerView,
      props: { mode: 'wild' },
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
