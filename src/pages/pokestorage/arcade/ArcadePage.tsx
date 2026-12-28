import type { ArcadeRoute } from '../../routing'
import { ArcadePicker } from './ArcadePicker'
import { ArcadePlayer } from './ArcadePlayer'
import { ArcadeTrade } from './ArcadeTrade'

export default function ArcadePage({ route }: { route: ArcadeRoute }) {
  const { gameId, run, mode } = route
  if (run)
    return (
      <ArcadePlayer
        key={gameId + run}
        gameId={gameId}
        run={run}
        tv={mode === 'tv'}
      />
    )
  if (mode === 'trade') return <ArcadeTrade key={gameId} route={route} />
  return <ArcadePicker key={gameId} route={route} />
}
