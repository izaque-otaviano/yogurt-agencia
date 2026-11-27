import * as React from 'react'
import { motion, AnimatePresence, LayoutGroup, MotionConfig } from 'motion/react'
import { cn } from '@/lib/utils'
import { MaterialSymbol } from '@/components/ui/material-symbol'

/*
 * Member selector, adapted from the shadcn-style component for this app:
 * - motion/react (the package framer-motion became, already a dependency) instead of framer-motion
 * - Google Material Symbols instead of lucide-react
 * - the app's colour tokens (accent, card, ink, muted, line, float) instead of shadcn's, whose "muted" means a background
 * - type="button" everywhere, so it can sit inside a <form> without submitting it
 */

export interface Member {
  id: string
  name: string
  email?: string
  avatar?: string
}

export interface MemberSelectorLabels {
  add: string
  search: string
  empty: string
}

export interface MemberSelectorProps {
  members: Member[]
  selected: string[]
  onChange: (selected: string[]) => void
  max?: number
  maxVisible?: number
  label?: string
  labels?: Partial<MemberSelectorLabels>
  className?: string
}

const defaultLabels: MemberSelectorLabels = { add: 'Add', search: 'Search people…', empty: 'No one found' }

function getInitials(name: string): string {
  return name.split(' ').filter(Boolean).map(n => n[0]).join('').toUpperCase().slice(0, 2)
}

/** "Dra. Paula Lima" reads as "Dra. Paula", "Marina Souza" as "Marina" */
function shortName(name: string): string {
  const words = name.trim().split(/\s+/)
  return words[0]?.endsWith('.') && words[1] ? `${words[0]} ${words[1]}` : words[0] ?? name
}

function Face({ member, size, selected }: { member: Member; size: string; selected: boolean }) {
  return <div className={cn('relative shrink-0 overflow-hidden rounded-full transition-all duration-200', size, !selected && 'opacity-50 group-hover:opacity-75')}>
    {member.avatar
      ? <img src={member.avatar} alt="" className={cn('h-full w-full object-cover transition-all duration-200', !selected && 'grayscale')} />
      : <div className={cn('flex h-full w-full items-center justify-center text-sm font-medium transition-colors duration-200',
          selected ? 'bg-accent-soft text-accent' : 'bg-card text-muted')}>{getInitials(member.name)}</div>}
  </div>
}

function Avatar({ member, isSelected, onClick }: { member: Member; isSelected: boolean; onClick: () => void }) {
  return <motion.button
    type="button"
    layoutId={`member-${member.id}`}
    onClick={onClick}
    aria-pressed={isSelected}
    aria-label={member.name}
    title={member.email ? `${member.name} · ${member.email}` : member.name}
    className="group relative flex cursor-pointer flex-col items-center gap-1.5 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
    whileHover={{ scale: 1.05 }}
    whileTap={{ scale: 0.95 }}
    transition={{ type: 'spring', stiffness: 400, damping: 25 }}
  >
    <Face member={member} size="h-12 w-12" selected={isSelected} />
    <AnimatePresence>
      {!isSelected && <motion.div
        initial={{ scale: 0, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 500, damping: 30 }}
        className="absolute right-0 bottom-5 flex h-4 w-4 items-center justify-center rounded-full bg-ink text-bg shadow-[var(--shadow-soft)]"
      >
        <MaterialSymbol name="add" size={12} />
      </motion.div>}
    </AnimatePresence>
    <motion.span
      layoutId={`member-name-${member.id}`}
      className={cn('max-w-[64px] truncate text-xs font-medium transition-colors duration-200', isSelected ? 'text-ink' : 'text-muted')}
    >
      {shortName(member.name)}
    </motion.span>
  </motion.button>
}

function AddButton({ onClick, isOpen, label }: { onClick: () => void; isOpen: boolean; label: string }) {
  return <motion.button
    type="button"
    onClick={onClick}
    aria-expanded={isOpen}
    aria-haspopup="listbox"
    className="group flex cursor-pointer flex-col items-center gap-1.5 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
    whileHover={{ scale: 1.05 }}
    whileTap={{ scale: 0.95 }}
  >
    <div className={cn('flex h-12 w-12 items-center justify-center rounded-full border-2 border-dashed transition-all duration-200',
      isOpen ? 'border-accent bg-accent-soft' : 'border-muted/40 hover:border-muted/60 hover:bg-card')}>
      <motion.div animate={{ rotate: isOpen ? 45 : 0 }} transition={{ duration: 0.2 }} className={cn('transition-colors duration-200', isOpen ? 'text-accent' : 'text-muted')}>
        <MaterialSymbol name="add" size={22} />
      </motion.div>
    </div>
    <span className={cn('text-xs font-medium transition-colors duration-200', isOpen ? 'text-accent' : 'text-muted')}>{label}</span>
  </motion.button>
}

function Dropdown({ members, selected, onSelect, searchQuery, onSearchChange, labels, onClose }: {
  members: Member[]; selected: string[]; onSelect: (id: string) => void
  searchQuery: string; onSearchChange: (query: string) => void; labels: MemberSelectorLabels; onClose: () => void
}) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  React.useEffect(() => { inputRef.current?.focus() }, [])

  const filteredMembers = React.useMemo(() => {
    const query = searchQuery.toLowerCase()
    return members
      .filter(m => m.name.toLowerCase().includes(query) || m.email?.toLowerCase().includes(query))
      .sort((a, b) => Number(selected.includes(b.id)) - Number(selected.includes(a.id)))
  }, [members, selected, searchQuery])

  return <motion.div
    initial={{ opacity: 0, y: -10, scale: 0.95 }}
    animate={{ opacity: 1, y: 0, scale: 1 }}
    exit={{ opacity: 0, y: -10, scale: 0.95 }}
    transition={{ duration: 0.2, ease: 'easeOut' }}
    onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}
    className="absolute top-full left-0 z-50 mt-2 w-72 overflow-hidden rounded-xl border border-line bg-float shadow-[var(--shadow)]"
  >
    <div className="border-b border-line p-3">
      <div className="relative">
        <MaterialSymbol name="search" size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
        <input
          ref={inputRef}
          type="search"
          value={searchQuery}
          onChange={e => onSearchChange(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') e.preventDefault() }}
          placeholder={labels.search}
          aria-label={labels.search}
          className="w-full rounded-lg border border-transparent bg-card py-2 pr-3 pl-9 text-sm text-ink outline-none transition-colors placeholder:text-muted focus:border-accent/50 focus:bg-bg"
        />
      </div>
    </div>
    <div role="listbox" aria-multiselectable="true" className="max-h-64 overflow-y-auto">
      <AnimatePresence mode="popLayout">
        {filteredMembers.map((member, index) => {
          const isSelected = selected.includes(member.id)
          return <motion.button
            type="button"
            role="option"
            aria-selected={isSelected}
            key={member.id}
            layout
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 10 }}
            transition={{ delay: index * 0.02, duration: 0.15 }}
            onClick={() => onSelect(member.id)}
            className={cn('flex w-full cursor-pointer items-center gap-3 px-3 py-2.5 transition-colors outline-none focus-visible:bg-card',
              isSelected ? 'bg-accent-soft hover:bg-accent-soft' : 'hover:bg-card')}
          >
            <div className={cn('h-9 w-9 shrink-0 overflow-hidden rounded-full transition-all duration-200', !isSelected && 'opacity-60 grayscale')}>
              {member.avatar
                ? <img src={member.avatar} alt="" className="h-full w-full object-cover" />
                : <div className={cn('flex h-full w-full items-center justify-center text-xs font-medium', isSelected ? 'bg-accent-soft text-accent' : 'bg-card text-muted')}>{getInitials(member.name)}</div>}
            </div>
            <div className="min-w-0 flex-1 text-left">
              <div className={cn('truncate text-sm font-medium transition-colors', isSelected ? 'text-ink' : 'text-ink/80')}>{member.name}</div>
              {member.email && <div className="truncate text-xs text-muted">{member.email}</div>}
            </div>
            <div className={cn('flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-all duration-200',
              isSelected ? 'bg-primary text-primary-ink' : 'border-2 border-muted/30')}>
              {isSelected && <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 30 }}>
                <MaterialSymbol name="check" size={14} />
              </motion.div>}
            </div>
          </motion.button>
        })}
      </AnimatePresence>
      {filteredMembers.length === 0 && <div className="px-3 py-8 text-center text-sm text-muted">{labels.empty}</div>}
    </div>
  </motion.div>
}

const MemberSelector = React.forwardRef<HTMLDivElement, MemberSelectorProps>(
  ({ members, selected, onChange, max, maxVisible = 5, label, labels, className }, ref) => {
    const text = { ...defaultLabels, ...labels }
    const [isOpen, setIsOpen] = React.useState(false)
    const [searchQuery, setSearchQuery] = React.useState('')
    const containerRef = React.useRef<HTMLDivElement>(null)
    const labelId = React.useId()

    const close = React.useCallback(() => { setIsOpen(false); setSearchQuery('') }, [])

    React.useEffect(() => {
      function handleClickOutside(event: MouseEvent) {
        if (containerRef.current && !containerRef.current.contains(event.target as Node)) close()
      }
      document.addEventListener('mousedown', handleClickOutside)
      return () => document.removeEventListener('mousedown', handleClickOutside)
    }, [close])

    const sortedMembers = React.useMemo(
      () => [...members].sort((a, b) => Number(selected.includes(b.id)) - Number(selected.includes(a.id))),
      [members, selected])
    const visibleMembers = sortedMembers.slice(0, maxVisible)

    const toggleMember = (id: string) => {
      if (selected.includes(id)) onChange(selected.filter(s => s !== id))
      else if (!max || selected.length < max) onChange([...selected, id])
    }

    return <MotionConfig reducedMotion="user">
      <div ref={ref} className={cn('relative', className)} role="group" aria-labelledby={label ? labelId : undefined}>
        {label && <div id={labelId} className="mb-3 text-xs text-muted">{label}</div>}
        <div ref={containerRef} className="flex flex-wrap items-start gap-4">
          <LayoutGroup>
            {visibleMembers.map(member => <Avatar key={member.id} member={member} isSelected={selected.includes(member.id)} onClick={() => toggleMember(member.id)} />)}
            <div className="relative">
              <AddButton label={text.add} isOpen={isOpen} onClick={() => isOpen ? close() : setIsOpen(true)} />
              <AnimatePresence>
                {isOpen && <Dropdown members={members} selected={selected} onSelect={toggleMember} searchQuery={searchQuery}
                  onSearchChange={setSearchQuery} labels={text} onClose={close} />}
              </AnimatePresence>
            </div>
          </LayoutGroup>
        </div>
      </div>
    </MotionConfig>
  })

MemberSelector.displayName = 'MemberSelector'

export { MemberSelector }
