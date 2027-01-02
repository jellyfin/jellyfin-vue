import { watch } from 'vue';
import {
  createRouter,
  createWebHashHistory,
  createWebHistory
} from 'vue-router';
import { isStr } from '@jellyfin-vue/shared/validation';
import { remote } from '../remote/index.ts';
import { adminGuard } from './middlewares/admin-pages.ts';
import { loginGuard } from './middlewares/login.ts';
import { lowercaseGuard } from './middlewares/lowercase.ts';
import { metaGuard } from './middlewares/meta.ts';
import { validateGuard } from './middlewares/validate.ts';
import { jsonConfig } from '#/utils/external-config.ts';

export const router = createRouter({
  history:
    jsonConfig.routerMode === 'history'
      ? createWebHistory()
      : createWebHashHistory(),
  routes: []
});

/**
 * Middleware pipeline: The order IS IMPORTANT (meta handling should always go last)
 *
 * Route-specific guards should be defined in the route itself, not here.
 */
router.beforeEach(lowercaseGuard);
router.beforeEach(loginGuard);
router.beforeEach(adminGuard);
router.beforeEach(validateGuard);
router.beforeEach(metaGuard);

/**
 * Replaces the 'back' function, taking into account if there's a previous page or not.
 * If there's no previous page in history, we ensure we want to go home
 */
const backTransition = 'slide-x';

router.back = () => {
  const route = router.currentRoute;

  /**
   * Play the default page transition but reversed, to play a different effect when going
   * to the previous page.
   */
  route.value.meta.layout.transition = {
    enter: 'slide-x-reverse',
    leave: route.value.meta.layout.transition.leave ?? backTransition
  };

  if (isStr(router.options.history.state.back)) {
    router.go(-1);
  } else {
    void router.replace('/');
  }
};

/**
 * Re-run the middleware pipeline when the user logs out or state is cleared,
 * no additional logic is here so we can keep the the login middleware
 * is the only source of truth.
 *
 * It watches the values the guards read, not the user and server objects: the auth plugin replaces
 * those with fresh copies of the same data whenever it refreshes them (at every start), and a forced
 * re-run of the current route that overlaps a pending navigation cancels it.
 */
watch([
  remote.auth.currentUserId,
  () => remote.auth.currentUser.value?.Policy?.IsAdministrator,
  () => remote.auth.currentServer.value?.Id,
  () => remote.auth.currentServer.value?.StartupWizardCompleted,
  remote.auth.addedServers
], () => {
  void router.replace({
    ...router.currentRoute.value,
    force: true
  });
}, { flush: 'sync' });
