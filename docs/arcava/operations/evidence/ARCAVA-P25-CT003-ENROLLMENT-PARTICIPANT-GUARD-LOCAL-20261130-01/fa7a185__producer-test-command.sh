set -eu
classes="$(mktemp -d /private/tmp/ct003-classes.XXXXXX)"
base=services/api/src
javac -Xlint:all -Werror -d "$classes" "$base"/main/java/com/projectb/api/domain/{JourneyKernel,JourneyJournal,C19LocalReview,C19TimePlan,C19MaterialRefs,C19GoalContext,GoalProposalAdapter}.java "$base"/main/java/com/projectb/api/json/JsonMini.java "$base"/main/java/com/projectb/api/http/{JourneyHttpServer,JourneyProducer,TrustedKdbVerifier,TrustedPiacVerifier}.java "$base"/test/java/com/projectb/api/http/JourneyProducerTest.java
java -cp "$classes" com.projectb.api.http.JourneyProducerTest
