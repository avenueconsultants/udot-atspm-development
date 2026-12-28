import Sidebar from '@/components/sidebar/Sidebar'
import Toast from '@/components/toast'
import { Box, useTheme } from '@mui/material'
import React from 'react'
import Topbar from './topbar'

interface LayoutProps {
  children: React.ReactNode
}

export default function Layout({ children }: LayoutProps) {
  const theme = useTheme()

  return (
    <Box className="app" sx={{ display: 'flex' }}>
      <Box
        component="main"
        className="content"
        sx={{
          backgroundColor: theme.palette.background.default,
        }}
      >
        <Topbar />
        <Box
          sx={{
            minHeight: `calc(100vh - 73px)`,
            width: '100%',
            p: 3,
            transition: 'width 0.3s ease-out',
            [theme.breakpoints.down('sm')]: {
              padding: theme.spacing(1),
              '& .MuiPaper-root:not(.MuiPopover-paper)': { maxWidth: '100%' },
              '& .MuiDateCalendar-root, & .MuiDayCalendar-root': {
                maxWidth: '100%',
              },
              '& .MuiPickersDay-root, & .MuiDayCalendar-weekDayLabel': {
                width: 'min(36px, 9vw)',
                mx: '1px',
              },
            },
            [theme.breakpoints.down('xs')]: {
              padding: theme.spacing(0),
            },
          }}
        >
          {children}
        </Box>
        <Sidebar />
        <Toast />
      </Box>
    </Box>
  )
}
