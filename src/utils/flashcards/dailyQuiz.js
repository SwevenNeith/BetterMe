const DAILY_QUIZ_KEY = 'betterme-flashcards-daily-quiz'

function localDateIso(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function dailyQuizDoneToday(date = new Date()) {
  try {
    return localStorage.getItem(DAILY_QUIZ_KEY) === localDateIso(date)
  } catch {
    return false
  }
}

export function markDailyQuizDone(date = new Date()) {
  try {
    localStorage.setItem(DAILY_QUIZ_KEY, localDateIso(date))
  } catch {
    /* stockage indisponible */
  }
}
