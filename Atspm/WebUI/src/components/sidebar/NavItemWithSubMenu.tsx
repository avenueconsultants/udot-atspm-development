import { useSidebarStore } from '@/stores/sidebar'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import {
  Box,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  MenuItem,
  MenuList,
  Paper,
  Popper,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material'
import { useRouter } from 'next/router'
import React from 'react'

type SubItem = {
  text: string
  url: string
}

type NavItemFlyoutProps = {
  icon?: React.ReactNode
  text: string
  subItems: SubItem[]
}

export default function NavItemFlyout({
  icon,
  text,
  subItems,
}: NavItemFlyoutProps) {
  const router = useRouter()
  const theme = useTheme()
  const narrow = useMediaQuery(theme.breakpoints.down('sm'))
  const { toggleSidebar } = useSidebarStore()

  const [mode, setMode] = React.useState<'hover' | 'focus' | null>(null)
  const open = mode !== null
  const menuId = React.useId()
  const trigger = React.useRef<HTMLDivElement>(null)
  const dismiss = () => {
    setMode(null)
    trigger.current?.focus()
  }
  const anchorRef = React.useRef<HTMLDivElement | null>(null)
  const popperRef = React.useRef<HTMLDivElement | null>(null)

  const handleParentMouseEnter = () => {
    setMode((current) => current ?? 'hover')
  }

  const handleParentMouseLeave = (e: React.MouseEvent) => {
    if (
      mode === 'focus' ||
      (e.relatedTarget instanceof Node &&
        popperRef.current?.contains(e.relatedTarget))
    ) {
      return
    }
    setMode(null)
  }

  const handlePopperMouseEnter = () => {
    setMode((current) => current ?? 'hover')
  }

  const handlePopperMouseLeave = (e: React.MouseEvent) => {
    if (
      mode === 'focus' ||
      (e.relatedTarget instanceof Node &&
        anchorRef.current?.contains(e.relatedTarget))
    ) {
      return
    }
    setMode(null)
  }

  const handleMenuItemClick = (url: string) => {
    toggleSidebar()
    router.push(url)
    setMode(null)
  }

  const isChildActive = subItems.some((item) => router.asPath === item.url)
  const baseColor = theme.palette.primary.main

  return (
    <Box
      component="li"
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          event.stopPropagation()
          dismiss()
        }
      }}
    >
      <Box
        ref={anchorRef}
        onMouseEnter={handleParentMouseEnter}
        onMouseLeave={handleParentMouseLeave}
      >
        <ListItemButton
          ref={trigger}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? menuId : undefined}
          onClick={() =>
            setMode((current) => (current === 'focus' ? null : 'focus'))
          }
          onKeyDown={(event) => {
            if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
              event.preventDefault()
              setMode('focus')
            }
          }}
          selected={isChildActive}
          sx={{
            py: 0.5,
            color: theme.palette.text.primary,
            '&.Mui-selected': {
              backgroundColor: `${baseColor}30`,
              borderRight: `4px solid ${baseColor}`,
            },
            '&:hover': {
              backgroundColor: `${baseColor}30`,
            },
          }}
        >
          {icon && (
            <ListItemIcon sx={{ minWidth: '40px' }}>{icon}</ListItemIcon>
          )}
          <ListItemText>
            <Typography fontWeight={400}>{text}</Typography>
          </ListItemText>
          <ChevronRightIcon fontSize="small" />
        </ListItemButton>
      </Box>
      <Popper
        open={open}
        anchorEl={anchorRef.current}
        placement={narrow ? 'bottom-start' : 'right-start'}
        style={{ zIndex: theme.zIndex.modal }}
      >
        <Paper
          sx={{ maxWidth: 'calc(100vw - 16px)' }}
          ref={popperRef}
          onMouseEnter={handlePopperMouseEnter}
          onMouseLeave={handlePopperMouseLeave}
        >
          <MenuList
            key={mode}
            id={menuId}
            aria-label={text}
            autoFocusItem={mode === 'focus'}
            onKeyDown={(event) => {
              if (event.key === 'Tab' || event.key === 'ArrowLeft') {
                event.preventDefault()
                dismiss()
              }
            }}
          >
            {subItems.map(({ text: subText, url }) => {
              const selected = router.asPath === url
              return (
                <MenuItem
                  key={url}
                  onClick={() => handleMenuItemClick(url)}
                  selected={selected}
                  sx={{
                    color: theme.palette.text.primary,
                    '&.Mui-selected': {
                      backgroundColor: `${baseColor}30`,
                    },
                    '&:hover': {
                      backgroundColor: `${baseColor}30`,
                    },
                  }}
                >
                  {subText}
                </MenuItem>
              )
            })}
          </MenuList>
        </Paper>
      </Popper>
    </Box>
  )
}
