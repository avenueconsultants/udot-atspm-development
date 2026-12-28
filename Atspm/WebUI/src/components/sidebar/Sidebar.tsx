import NavItemWithSubMenu from '@/components/sidebar/NavItemWithSubMenu'
import { topbarHeight } from '@/components/topbar'
import { useFlags } from '@/feature-flags/FeatureFlagContext'
import { useSideBarPermission } from '@/features/identity/pagesCheck'
import { useSidebarStore } from '@/stores/sidebar'
import AccessTimeOutlinedIcon from '@mui/icons-material/AccessTimeOutlined'
import AddchartOutlinedIcon from '@mui/icons-material/AddchartOutlined'
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined'
import FileDownloadIcon from '@mui/icons-material/FileDownload'
import QueryStatsIcon from '@mui/icons-material/QueryStats'
import RouteOutlinedIcon from '@mui/icons-material/RouteOutlined'
import ShowChartOutlinedIcon from '@mui/icons-material/ShowChartOutlined'
import SignalCellularAltOutlinedIcon from '@mui/icons-material/SignalCellularAltOutlined'
import SpeedOutlinedIcon from '@mui/icons-material/SpeedOutlined'
import { Box, Drawer, List, useTheme } from '@mui/material'
import Image from 'next/image'
import NavItem from './NavItem'
import Sponsor from './Sponsor'
import SubMenu from './SubMenu'

export const sidebarWidth = 300

export default function Sidebar() {
  const theme = useTheme()
  const { speedManagementTool } = useFlags()
  const { isSidebarOpen, toggleSidebar } = useSidebarStore()
  const hasDataViewPermission = useSideBarPermission('data:view')
  const hasWatchDogPermission = useSideBarPermission('watchdog:view')
  const hasLTGRPermission = useSideBarPermission('Report:view')

  const reportsList = [
    {
      text: 'Transit Signal Priority',
      url: '/reports/transit-signal-priority',
    },
    { text: 'Pedestrian Activity', url: '/reports/pedestrian-activity' },
  ]
  if (hasLTGRPermission) {
    reportsList.push({ text: 'Left Turn Gap', url: '/reports/left-turn-gap' })
  }

  return (
    <Drawer
      open={isSidebarOpen}
      onClose={toggleSidebar}
      PaperProps={{
        sx: {
          height: `calc(100% - ${topbarHeight}px)`,
          top: topbarHeight,
          backgroundColor: theme.palette.background.paper,
          border: 'none',
          boxShadow: '2',
          width: sidebarWidth,
        },
      }}
    >
      <nav aria-label="Main navigation">
        <List>
          <SubMenu subheader={'Operations'}>
            <NavItem
              icon={<SignalCellularAltOutlinedIcon />}
              text={'Performance Measures'}
              url={'/performance-measures'}
            />
            <NavItem
              icon={<ShowChartOutlinedIcon />}
              text={'Time-Space Diagrams'}
              url={'/time-space-diagrams'}
            />
            <NavItem
              icon={<AccessTimeOutlinedIcon />}
              text={'Time-of-Day'}
              url={'/time-of-day'}
            />
            <NavItem
              icon={<RouteOutlinedIcon />}
              text={'Link Pivot'}
              url={'/link-pivot'}
            />
            {reportsList.length > 0 && (
              <NavItemWithSubMenu
                icon={<DescriptionOutlinedIcon />}
                text="Reports"
                subItems={reportsList}
              />
            )}
            <NavItem
              icon={<AddchartOutlinedIcon />}
              text={'Aggregate Charts'}
              url={'/aggregate-charts'}
            />
            {/* TODO: need to add permission check for this */}
            {speedManagementTool && (
              <NavItem
                icon={<SpeedOutlinedIcon />}
                text={'Speed Management Tool'}
                url={'/speed-management-tool'}
              />
            )}
            {hasWatchDogPermission && (
              <NavItem
                icon={
                  <Image
                    alt="WatchDog Logo"
                    src="/images/dog.png"
                    width={0}
                    height={0}
                    style={{
                      width: '21px',
                      height: '21px',
                    }}
                  />
                }
                text={'Watchdog'}
                url={'/watchdog'}
              />
            )}
          </SubMenu>
          {hasDataViewPermission && (
            <SubMenu subheader={'Data'}>
              <NavItem
                icon={<FileDownloadIcon />}
                text={'Export'}
                url={'/data/export'}
              />
              <NavItem
                icon={<QueryStatsIcon />}
                text={'Usage'}
                url={'/data/usage'}
              />
            </SubMenu>
          )}
        </List>
      </nav>
      <Box
        sx={{
          marginTop: 'auto',
          marginBottom: '40px',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'flex-end',
        }}
      >
        <Sponsor />
      </Box>
    </Drawer>
  )
}
