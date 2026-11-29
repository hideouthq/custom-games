import { beforeEach, expect, mock, test } from 'bun:test'

type Done = (error?: string) => void
type Report = { board: string; value: number; done: Done }

const player = { slot: 1 }
let enrollable = true
let reports: Report[] = []

mock.module('modlock', () => ({
  bindScorePlayer: () => (enrollable ? { slot: 1, steamId: 1n, generation: 1, proof: 'p' } : undefined),
  log: () => true,
  players: () => [{ player, bot: false }],
  readBoard: () => {},
  reportScore: (_player: unknown, board: string, value: number, done: Done) => {
    reports.push({ board, value, done })
  },
}))

const { LeaderboardManager } = await import('./leaderboard_manager')

let board: InstanceType<typeof LeaderboardManager>

function answer(error?: string) {
  const sent = reports
  reports = []
  for (const report of sent) report.done(error)
  return sent.map(({ board, value }) => [board, value])
}

beforeEach(() => {
  enrollable = true
  reports = []
  board = new LeaderboardManager({ primaryBoard: 'wave', secondaryBoard: 'kills' })
})

test('kills skipped while the player cannot be enrolled are sent once enrolment works', () => {
  enrollable = false
  board.checkpointPlayer(player, 2, 5)
  expect(answer()).toEqual([])
  enrollable = true
  board.checkpointPlayer(player, 2, 6)
  expect(answer()).toEqual([['wave', 2], ['kills', 6]])
})

test('a refused checkpoint is sent again', () => {
  board.checkpointPlayer(player, 3, 10)
  expect(answer('backend down')).toEqual([['wave', 3], ['kills', 10]])
  board.checkpointPlayer(player, 3, 12)
  expect(answer()).toEqual([['wave', 3], ['kills', 12]])
  board.checkpointPlayer(player, 3, 12)
  expect(answer()).toEqual([])
})

test('kills in flight are not sent twice', () => {
  board.checkpointPlayer(player, 1, 4)
  const first = reports
  reports = []
  board.checkpointPlayer(player, 1, 7)
  expect(reports.map(({ board, value }) => [board, value])).toEqual([['wave', 1], ['kills', 3]])
  for (const report of first) report.done()
  answer()
  board.checkpointPlayer(player, 1, 7)
  expect(answer()).toEqual([])
})

test('an answer from an earlier run leaves the new run alone', () => {
  board.checkpointPlayer(player, 5, 20)
  const late = reports
  reports = []
  board.startNewRun()
  for (const report of late) report.done()
  board.checkpointPlayer(player, 1, 2)
  expect(answer()).toEqual([['wave', 1], ['kills', 2]])
})
