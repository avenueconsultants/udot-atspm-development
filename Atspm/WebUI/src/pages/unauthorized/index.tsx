import Head from 'next/head'
const Unauthorized = () => {
  return (
    <div>
      <Head>
        <title>Unauthorized Access - ATSPM</title>
      </Head>
      <h1>Unauthorized Access</h1>
      <p>You do not have permission to access this page.</p>
    </div>
  )
}

export default Unauthorized
