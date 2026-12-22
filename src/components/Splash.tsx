import { motion } from 'motion/react'
import { EASE } from '../lib/motion'
import { dress, Shappo } from './Shappo'

/** Covers the moment the fonts are loading. Shappo walks in, then it lifts. */
export function Splash() {
  return (
    <motion.div
      className="splash" initial={{ opacity: 1 }} exit={{ opacity: 0, y: -24 }}
      transition={{ duration: 0.32, ease: EASE.out }}
    >
      <motion.div initial={{ x: -70, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ duration: 0.6, ease: EASE.out }}>
        <Shappo act="walk" outfit={dress('auto', new Date())} />
      </motion.div>
      <motion.p className="mega" initial={{ y: 18, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.45, delay: 0.12, ease: EASE.out }}>
        Steady
      </motion.p>
    </motion.div>
  )
}
