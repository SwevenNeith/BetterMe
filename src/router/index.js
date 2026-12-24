import { createRouter, createWebHistory } from 'vue-router'
import LoginView from '../views/LoginView.vue'
import AppLayout from '../layouts/AppLayout.vue'
import EmbedLayout from '../layouts/EmbedLayout.vue'

const DashboardView = () => import('../views/DashboardView.vue')
const TimeTableView = () => import('../views/TimeTableView.vue')
const SettingsView = () => import('../views/SettingsView.vue')
const MenstruationView = () => import('../views/MenstruationView.vue')
const MoodView = () => import('../views/MoodView.vue')
const ExercicesView = () => import('../views/ExercicesView.vue')
const ProjetsView = () => import('../views/ProjetsView.vue')
const ProjectDetailView = () => import('../views/ProjectDetailView.vue')
const HabitTrackerView = () => import('../views/HabitTrackerView.vue')
const TodoView = () => import('../views/TodoView.vue')
const LectureView = () => import('../views/LectureView.vue')
const BibliothequeBookDetailView = () => import('../views/BibliothequeBookDetailView.vue')
const TelevisionView = () => import('../views/TelevisionView.vue')
const TelevisionDetailView = () => import('../views/TelevisionDetailView.vue')
const JeuxView = () => import('../views/JeuxView.vue')
const LeagueOfLegendsView = () => import('../views/LeagueOfLegendsView.vue')
const LolMatchTrackerView = () => import('../views/LolMatchTrackerView.vue')
const LolSeasonHistoryView = () => import('../views/LolSeasonHistoryView.vue')
const SportView = () => import('../views/SportView.vue')
const SportWorkoutView = () => import('../views/SportWorkoutView.vue')
const WishListView = () => import('../views/WishListView.vue')
const CoursesView = () => import('../views/CoursesView.vue')
const FinancesView = () => import('../views/FinancesView.vue')
const CreationView = () => import('../views/CreationView.vue')
const PointsDeCroixView = () => import('../views/PointsDeCroixView.vue')
const BookstagramView = () => import('../views/BookstagramView.vue')
const BookstagramTemplateView = () => import('../views/BookstagramTemplateView.vue')
const ReadingSpoilChapterView = () => import('../views/ReadingSpoilChapterView.vue')
const ReadingSpoilBookView = () => import('../views/ReadingSpoilBookView.vue')
const ReadingBookDetailView = () => import('../views/ReadingBookDetailView.vue')
const RessourcesView = () => import('../views/RessourcesView.vue')
const JournalView = () => import('../views/JournalView.vue')
const JournalEntryView = () => import('../views/JournalEntryView.vue')
const BatteryView = () => import('../views/BatteryView.vue')
const BatteryCatalogView = () => import('../views/BatteryCatalogView.vue')
const BatteryHistoryView = () => import('../views/BatteryHistoryView.vue')
const NotesView = () => import('../views/NotesView.vue')
const DictionnaireView = () => import('../views/DictionnaireView.vue')
const FlashcardsView = () => import('../views/FlashcardsView.vue')
const FlashcardsQuizView = () => import('../views/FlashcardsQuizView.vue')
const FlashcardsStatsView = () => import('../views/FlashcardsStatsView.vue')
const WorkspaceView = () => import('../views/WorkspaceView.vue')

const CHUNK_RELOAD_KEY = 'betterme-chunk-reload'

function isDynamicImportChunkError(error) {
  const msg = error?.message ?? String(error)
  return (
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('error loading dynamically imported module')
  )
}

/** Routes authentifiées partagées (app + iframes embed). */
function createAppChildRoutes(namePrefix = '') {
  const n = (name) => (namePrefix ? `${namePrefix}${name}` : name)
  return [
    {
      path: 'dashboard',
      name: n('dashboard'),
      component: DashboardView,
    },
    {
      path: 'timetable',
      name: n('timetable'),
      component: TimeTableView,
    },
    {
      path: 'todo',
      name: n('todo'),
      component: TodoView,
    },
    {
      path: 'projets',
      name: n('projets'),
      component: ProjetsView,
    },
    {
      path: 'projets/:projectId',
      name: n('projet-detail'),
      component: ProjectDetailView,
    },
    {
      path: 'bibliotheque',
      name: n('bibliotheque'),
      component: LectureView,
    },
    {
      path: 'lecture',
      name: n('lecture'),
      redirect: (to) => ({ name: n('bibliotheque'), query: to.query, hash: to.hash }),
    },
    {
      path: 'lecture/:bookId',
      name: n('lecture-livre'),
      component: ReadingBookDetailView,
    },
    {
      path: 'lecture/:bookId/spoil/nouveau',
      name: n('lecture-spoil-nouveau'),
      component: ReadingSpoilChapterView,
    },
    {
      path: 'lecture/:bookId/spoil/:chapterId/edition',
      name: n('lecture-spoil-edition'),
      component: ReadingSpoilChapterView,
    },
    {
      path: 'lecture/:bookId/spoil/lire/:chapterId?',
      name: n('lecture-spoil-lecture'),
      component: ReadingSpoilBookView,
    },
    {
      path: 'bibliotheque/:workKey',
      name: n('bibliotheque-livre'),
      component: BibliothequeBookDetailView,
    },
    {
      path: 'television',
      name: n('television'),
      component: TelevisionView,
    },
    {
      path: 'television/:mediaType(movie|tv)/:tmdbId',
      name: n('television-fiche'),
      component: TelevisionDetailView,
    },
    {
      path: 'jeux',
      name: n('jeux'),
      component: JeuxView,
    },
    {
      path: 'league-of-legends',
      name: n('league-of-legends'),
      component: LeagueOfLegendsView,
    },
    {
      path: 'league-of-legends/partie',
      name: n('league-of-legends-partie'),
      component: LolMatchTrackerView,
    },
    {
      path: 'league-of-legends/saisons',
      name: n('league-of-legends-saisons'),
      component: LolSeasonHistoryView,
    },
    {
      path: 'sport',
      name: n('sport'),
      component: SportView,
    },
    {
      path: 'sport/seance/:sessionId',
      name: n('sport-seance'),
      component: SportWorkoutView,
    },
    {
      path: 'wishlist',
      name: n('wishlist'),
      component: WishListView,
    },
    {
      path: 'courses',
      name: n('courses'),
      component: CoursesView,
    },
    {
      path: 'creation',
      name: n('creation'),
      component: CreationView,
    },
    {
      path: 'points-de-croix',
      name: n('points-de-croix'),
      component: PointsDeCroixView,
    },
    {
      path: 'bookstagram',
      name: n('bookstagram'),
      component: BookstagramView,
    },
    {
      path: 'bookstagram/template',
      name: n('bookstagram-template'),
      component: BookstagramTemplateView,
    },
    {
      path: 'finances',
      name: n('finances'),
      component: FinancesView,
    },
    {
      path: 'ressources',
      name: n('ressources'),
      component: RessourcesView,
    },
    {
      path: 'journal',
      name: n('journal'),
      component: JournalView,
    },
    {
      path: 'journal/nouveau',
      name: n('journal-nouveau'),
      component: JournalEntryView,
    },
    {
      path: 'journal/:entryId',
      name: n('journal-entree'),
      component: JournalEntryView,
    },
    {
      path: 'battery',
      name: n('battery'),
      component: BatteryView,
    },
    {
      path: 'battery/catalogue',
      name: n('battery-catalogue'),
      component: BatteryCatalogView,
    },
    {
      path: 'battery/historique',
      name: n('battery-historique'),
      component: BatteryHistoryView,
    },
    {
      path: 'notes/coffre/:vaultId/graphe',
      name: n('notes-vault-graph'),
      component: NotesView,
    },
    {
      path: 'notes/coffre/:vaultId/:noteId',
      name: n('notes-vault-detail'),
      component: NotesView,
    },
    {
      path: 'notes/coffre/:vaultId',
      name: n('notes-vault'),
      component: NotesView,
    },
    {
      path: 'notes',
      name: n('notes'),
      component: NotesView,
    },
    {
      path: 'notes/graphe',
      name: n('notes-graph'),
      component: NotesView,
    },
    {
      path: 'notes/:noteId',
      name: n('notes-detail'),
      component: NotesView,
    },
    {
      path: 'dictionnaire',
      name: n('dictionnaire'),
      component: DictionnaireView,
    },
    {
      path: 'flashcards',
      name: n('flashcards'),
      component: FlashcardsView,
    },
    {
      path: 'flashcards/quizz',
      name: n('flashcards-quiz'),
      component: FlashcardsQuizView,
    },
    {
      path: 'flashcards/statistiques',
      name: n('flashcards-stats'),
      component: FlashcardsStatsView,
    },
    {
      path: 'habit-tracker',
      name: n('habit-tracker'),
      component: HabitTrackerView,
    },
    {
      path: 'menstruation',
      name: n('menstruation'),
      component: MenstruationView,
    },
    {
      path: 'exercices',
      name: n('exercices'),
      component: ExercicesView,
    },
    {
      path: 'mood',
      name: n('mood'),
      component: MoodView,
    },
    {
      path: 'settings',
      name: n('settings'),
      component: SettingsView,
    },
  ]
}

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'login',
      component: LoginView,
    },
    {
      path: '/',
      component: AppLayout,
      children: [
        ...createAppChildRoutes(),
        {
          path: 'plan-de-travail',
          name: 'plan-de-travail',
          component: WorkspaceView,
        },
      ],
    },
    {
      // Iframes du Plan de Travail : mêmes pages, sans sidebar
      path: '/embed',
      component: EmbedLayout,
      children: createAppChildRoutes('embed-'),
    },
  ],
})

router.beforeEach((to, from) => {
  const fromEmbed = from.path.startsWith('/embed')
  if (!fromEmbed) return true

  if (to.path.startsWith('/embed')) return true
  if (to.name === 'login' || to.path === '/') return true

  // Garde la navigation interne aux iframes sous /embed/...
  const full = to.fullPath.startsWith('/') ? to.fullPath : `/${to.fullPath}`
  return `/embed${full}`
})

router.onError((error) => {
  if (!isDynamicImportChunkError(error)) return
  if (sessionStorage.getItem(CHUNK_RELOAD_KEY)) {
    sessionStorage.removeItem(CHUNK_RELOAD_KEY)
    return
  }
  sessionStorage.setItem(CHUNK_RELOAD_KEY, '1')
  window.location.reload()
})

router.afterEach(() => {
  sessionStorage.removeItem(CHUNK_RELOAD_KEY)
})

export default router
