// Runs each time Jenkins starts: makes (or updates) the "gitswitch" job from
// devops/04-jenkins/Jenkinsfile, so the job always matches the file.
import jenkins.model.Jenkins
import org.jenkinsci.plugins.workflow.cps.CpsFlowDefinition
import org.jenkinsci.plugins.workflow.job.WorkflowJob

def file = new File('/lab/04-jenkins/Jenkinsfile')
def jenkins = Jenkins.get()
def job = jenkins.getItem('gitswitch') ?: jenkins.createProject(WorkflowJob, 'gitswitch')
job.setDescription('The checks GitHub Actions runs on GitSwitch, then the download site: build, start, test. Defined in devops/04-jenkins/Jenkinsfile.')
// true: run in the Groovy sandbox, the safe mode for pipeline code.
job.setDefinition(new CpsFlowDefinition(file.text, true))
job.save()
println "seed-job: the gitswitch job now follows ${file}"
